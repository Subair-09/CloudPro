from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=256)
    expected_role: Literal["developer", "admin"] = "developer"


class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=10)


class LogoutRequest(BaseModel):
    refresh_token: str | None = None


class UserResponse(BaseModel):
    id: str
    name: str
    email: EmailStr
    role: Literal["developer", "admin"]
    avatarInitials: str
    team: str
    jobTitle: str
    roleTag: str = "Software Developer"
    mustChangePassword: bool = False
    status: Literal["active", "suspended"]
    createdAt: datetime
    lastActiveAt: datetime

    @classmethod
    def from_orm_user(cls, user: object) -> "UserResponse":
        job_title = getattr(user, "job_title", "Software Engineer")
        role_tag = getattr(user, "specialty_tag", None) or job_title
        return cls(
            id=getattr(user, "id"),
            name=getattr(user, "full_name"),
            email=getattr(user, "email"),
            role=getattr(user, "role"),
            avatarInitials=getattr(user, "avatar_initials"),
            team=getattr(user, "team"),
            jobTitle=job_title,
            roleTag=role_tag,
            mustChangePassword=bool(getattr(user, "must_change_password", False)),
            status=getattr(user, "account_status"),
            createdAt=getattr(user, "created_at"),
            lastActiveAt=getattr(user, "last_active_at"),
        )


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class CreateDeveloperRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    team: str = Field(..., min_length=2, max_length=100)
    job_title: str = Field(default="Software Developer", min_length=2, max_length=100)
    role_tag: str | None = Field(default=None, min_length=2, max_length=80)
    role: Literal["developer", "admin"] = "developer"
    must_change_password: bool = True


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)
