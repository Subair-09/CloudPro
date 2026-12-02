import re
from datetime import datetime, timezone
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from ..core.database import get_db
from ..core.security import (
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    hash_password,
    verify_password,
)
from ..models.platform import AuditLog, RefreshToken, User
from ..schemas.auth import ChangePasswordRequest, LoginRequest, TokenResponse, UserResponse

bearer_scheme = HTTPBearer(auto_error=False)


def authenticate_user(db: Session, payload: LoginRequest) -> TokenResponse:
    normalized_email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()

    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email address or password.",
        )

    if user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been suspended by a Platform Administrator.",
        )

    if user.role != payload.expected_role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account does not have {payload.expected_role} portal permissions.",
        )

    user.last_active_at = datetime.now(timezone.utc)
    access_token, expires_in = create_access_token(user.id, user.role)
    refresh_token, jti, expires_at = create_refresh_token(user.id, user.role)

    db.add(
        RefreshToken(
            id=jti,
            user_id=user.id,
            expires_at=expires_at,
            revoked=False,
        )
    )
    db.add(
        AuditLog(
            user_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action="USER_LOGIN",
            target=user.email,
            description=f"{user.role.title()} signed into CloudPro.",
            severity="info",
        )
    )
    db.commit()
    db.refresh(user)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=UserResponse.from_orm_user(user),
    )


def refresh_access_token(db: Session, refresh_token_str: str) -> TokenResponse:
    try:
        payload = decode_refresh_token(refresh_token_str)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has expired. Please sign in again.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token.",
        )

    jti = payload.get("jti")
    user_id = payload.get("sub")
    if not jti or not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed refresh token.",
        )

    token_row = db.query(RefreshToken).filter(RefreshToken.id == jti).first()
    if not token_row or token_row.revoked:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has been revoked.",
        )

    expires_at = token_row.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has expired.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user or user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive or unavailable.",
        )

    # Rotate refresh token
    token_row.revoked = True
    new_access, expires_in = create_access_token(user.id, user.role)
    new_refresh, new_jti, new_expires_at = create_refresh_token(user.id, user.role)

    db.add(
        RefreshToken(
            id=new_jti,
            user_id=user.id,
            expires_at=new_expires_at,
            revoked=False,
        )
    )
    db.commit()

    return TokenResponse(
        access_token=new_access,
        refresh_token=new_refresh,
        expires_in=expires_in,
        user=UserResponse.from_orm_user(user),
    )


def revoke_refresh_token(
    db: Session,
    user: User,
    refresh_token_str: str | None,
) -> None:
    if refresh_token_str:
        try:
            payload = decode_refresh_token(refresh_token_str)
            jti = payload.get("jti")
            if jti:
                row = (
                    db.query(RefreshToken)
                    .filter(RefreshToken.id == jti, RefreshToken.user_id == user.id)
                    .first()
                )
                if row:
                    row.revoked = True
        except jwt.PyJWTError:
            pass
    else:
        db.query(RefreshToken).filter(
            RefreshToken.user_id == user.id, RefreshToken.revoked.is_(False)
        ).update({"revoked": True})

    db.add(
        AuditLog(
            user_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action="USER_LOGOUT",
            target=user.email,
            description=f"{user.full_name} signed out.",
            severity="info",
        )
    )
    db.commit()


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
        )

    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Access token has expired.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate access token.",
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found.",
        )

    if user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended.",
        )

    return user


def change_user_password(
    db: Session,
    user: User,
    payload: ChangePasswordRequest,
) -> TokenResponse:
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current / temporary password is incorrect.",
        )

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="New password must be different from your temporary password.",
        )

    has_letter = bool(re.search(r"[A-Za-z]", payload.new_password))
    has_digit_or_symbol = bool(re.search(r"[0-9\W_]", payload.new_password))
    if len(payload.new_password) < 8 or not (has_letter and has_digit_or_symbol):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="New password must be at least 8 characters and include letters plus a number or symbol.",
        )

    now = datetime.now(timezone.utc)
    was_first_login = bool(user.must_change_password)
    user.hashed_password = hash_password(payload.new_password)
    user.must_change_password = False
    user.last_active_at = now

    # Revoke prior refresh tokens and rotate to a fresh session
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user.id,
        RefreshToken.revoked.is_(False),
    ).update({"revoked": True})

    access_token, expires_in = create_access_token(user.id, user.role)
    refresh_token, jti, expires_at = create_refresh_token(user.id, user.role)
    db.add(
        RefreshToken(
            id=jti,
            user_id=user.id,
            expires_at=expires_at,
            revoked=False,
        )
    )
    db.add(
        AuditLog(
            user_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action="FIRST_LOGIN_PASSWORD_RESET" if was_first_login else "USER_PASSWORD_CHANGED",
            target=user.email,
            description=(
                f"{user.full_name} completed required first-login password setup."
                if was_first_login
                else f"{user.full_name} updated their account password."
            ),
            severity="info",
            timestamp=now,
        )
    )
    db.commit()
    db.refresh(user)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=UserResponse.from_orm_user(user),
    )


def require_developer(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "developer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Developer role required for this endpoint.",
        )
    if current_user.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="First-login password reset required before accessing platform resources.",
        )
    return current_user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    if current_user.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="First-login password reset required before accessing administration controls.",
        )
    return current_user
