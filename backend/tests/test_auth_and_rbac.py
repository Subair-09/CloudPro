from tests.conftest import auth_headers_for


def test_developer_and_admin_login_and_me(client):
    dev_login = client.post(
        "/api/auth/login",
        json={
            "email": "subair@company.com",
            "password": "DevPass!123",
            "expected_role": "developer",
        },
    )
    assert dev_login.status_code == 200
    body = dev_login.json()
    assert body["user"]["email"] == "subair@company.com"
    assert body["user"]["role"] == "developer"
    assert "hashed_password" not in body["user"]

    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["email"] == "subair@company.com"


def test_login_rejects_wrong_password_and_wrong_portal_role(client):
    bad_pw = client.post(
        "/api/auth/login",
        json={
            "email": "subair@company.com",
            "password": "WrongPassword!",
            "expected_role": "developer",
        },
    )
    assert bad_pw.status_code == 401

    wrong_role = client.post(
        "/api/auth/login",
        json={
            "email": "subair@company.com",
            "password": "DevPass!123",
            "expected_role": "admin",
        },
    )
    assert wrong_role.status_code == 403


def test_refresh_token_rotation_and_logout_revocation(client):
    login = client.post(
        "/api/auth/login",
        json={
            "email": "admin@company.com",
            "password": "AdminPass!123",
            "expected_role": "admin",
        },
    )
    assert login.status_code == 200
    tokens = login.json()

    refreshed = client.post(
        "/api/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert refreshed.status_code == 200
    new_tokens = refreshed.json()
    assert new_tokens["access_token"] != tokens["access_token"]

    # Old refresh token must be revoked after rotation
    reused = client.post(
        "/api/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert reused.status_code == 401

    # Logout revokes current refresh token
    logout = client.post(
        "/api/auth/logout",
        headers={"Authorization": f"Bearer {new_tokens['access_token']}"},
        json={"refresh_token": new_tokens["refresh_token"]},
    )
    assert logout.status_code == 200

    after_logout = client.post(
        "/api/auth/refresh",
        json={"refresh_token": new_tokens["refresh_token"]},
    )
    assert after_logout.status_code == 401


def test_rbac_blocks_cross_role_access(client):
    dev_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    # Developers cannot access admin endpoints
    for endpoint in [
        "/api/admin/dashboard",
        "/api/admin/requests",
        "/api/admin/users",
        "/api/admin/audit-logs",
        "/api/admin/policies",
    ]:
        resp = client.get(endpoint, headers=dev_headers)
        assert resp.status_code == 403, f"Expected 403 for developer on {endpoint}"

    # Admins cannot submit developer infrastructure requests or access developer dashboard
    admin_submit = client.post(
        "/api/requests",
        headers=admin_headers,
        json={
            "resourceType": "EC2",
            "environment": "Development",
            "region": "eu-west-1",
            "businessJustification": "Testing admin role restriction on request endpoint.",
            "spec": {
                "kind": "EC2",
                "applicationName": "admin-test-app",
                "instanceType": "t3.medium",
                "storageSizeGb": 50,
            },
        },
    )
    assert admin_submit.status_code == 403
    assert client.get("/api/developer/dashboard", headers=admin_headers).status_code == 403


def test_admin_creates_developer_and_can_suspend(client):
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    created = client.post(
        "/api/admin/users",
        headers=admin_headers,
        json={
            "full_name": "Jane Okafor",
            "email": "jane.okafor@company.com",
            "password": "StrongPassword!99",
            "team": "Checkout",
            "job_title": "Backend Engineer",
        },
    )
    assert created.status_code == 201
    user_id = created.json()["id"]

    # Newly created developer can log in
    jane_login = client.post(
        "/api/auth/login",
        json={
            "email": "jane.okafor@company.com",
            "password": "StrongPassword!99",
            "expected_role": "developer",
        },
    )
    assert jane_login.status_code == 200

    # Suspend Jane -> login is blocked
    suspended = client.patch(
        f"/api/admin/users/{user_id}/status",
        headers=admin_headers,
        json={"status": "suspended"},
    )
    assert suspended.status_code == 200
    assert suspended.json()["status"] == "suspended"

    blocked_login = client.post(
        "/api/auth/login",
        json={
            "email": "jane.okafor@company.com",
            "password": "StrongPassword!99",
            "expected_role": "developer",
        },
    )
    assert blocked_login.status_code == 403


def test_user_tag_assignment_invite_only_and_first_login_password_reset(client):
    # Unprovisioned user not added by admin cannot log in
    stranger = client.post(
        "/api/auth/login",
        json={
            "email": "stranger@company.com",
            "password": "AnyPassword!123",
            "expected_role": "developer",
        },
    )
    assert stranger.status_code == 401

    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    # Admin creates Data Engineer with temp password and required first-login reset
    created = client.post(
        "/api/admin/users",
        headers=admin_headers,
        json={
            "full_name": "Kemi Balogun",
            "email": "kemi.balogun@company.com",
            "password": "TempPass!123",
            "team": "Data Platform",
            "job_title": "Data Engineer",
            "role_tag": "Data Engineer",
            "must_change_password": True,
        },
    )
    assert created.status_code == 201
    created_body = created.json()
    assert created_body["roleTag"] == "Data Engineer"
    assert created_body["mustChangePassword"] is True
    user_id = created_body["id"]

    # First login returns mustChangePassword=True and blocks dashboard access until reset
    first_login = client.post(
        "/api/auth/login",
        json={
            "email": "kemi.balogun@company.com",
            "password": "TempPass!123",
            "expected_role": "developer",
        },
    )
    assert first_login.status_code == 200
    first_tokens = first_login.json()
    assert first_tokens["user"]["mustChangePassword"] is True
    assert first_tokens["user"]["roleTag"] == "Data Engineer"

    kemi_headers = {"Authorization": f"Bearer {first_tokens['access_token']}"}
    blocked_dash = client.get("/api/developer/dashboard", headers=kemi_headers)
    assert blocked_dash.status_code == 403
    assert "password reset required" in blocked_dash.json()["detail"].lower()

    # Reusing the temporary password as new password is rejected
    same_pw = client.post(
        "/api/auth/change-password",
        headers=kemi_headers,
        json={"current_password": "TempPass!123", "new_password": "TempPass!123"},
    )
    assert same_pw.status_code == 422

    # Changing to a new strong password unlocks platform access
    changed = client.post(
        "/api/auth/change-password",
        headers=kemi_headers,
        json={"current_password": "TempPass!123", "new_password": "KemiPersonal!987"},
    )
    assert changed.status_code == 200
    new_body = changed.json()
    assert new_body["user"]["mustChangePassword"] is False

    unlocked_dash = client.get(
        "/api/developer/dashboard",
        headers={"Authorization": f"Bearer {new_body['access_token']}"},
    )
    assert unlocked_dash.status_code == 200

    # Admin updates tag & issues temporary password requiring reset again
    tag_upd = client.patch(
        f"/api/admin/users/{user_id}/tag",
        headers=admin_headers,
        json={"roleTag": "ML Engineer", "team": "Applied AI"},
    )
    assert tag_upd.status_code == 200
    assert tag_upd.json()["roleTag"] == "ML Engineer"
    assert tag_upd.json()["team"] == "Applied AI"

    pw_reset = client.post(
        f"/api/admin/users/{user_id}/reset-password",
        headers=admin_headers,
        json={"temporary_password": "NextTemp!456", "must_change_password": True},
    )
    assert pw_reset.status_code == 200
    assert pw_reset.json()["mustChangePassword"] is True
