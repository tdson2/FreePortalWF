"""The public-facing captive portal — unauthenticated by design, this is
what a newly-connected guest device sees, not the admin dashboard.

Any device that isn't yet portal-authorized has its plain HTTP traffic
DNAT-redirected here (see app/services/network.py add_portal_redirect) and
is blocked from everything else, so opening any http:// site lands on this
form. Submitting it looks up the requester by source IP, marks that device
authorized, and lifts the block/redirect immediately.

Server-rendered plain HTML (no React/build step) since some OS captive-portal
mini-browsers have limited JS support and this only needs to survive a
single form submit.
"""

from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_db
from app.services import devices as devices_service

router = APIRouter(tags=["portal"])

# Mirrors the admin dashboard's design tokens (src/index.css) so the guest
# form doesn't look like a different product bolted on.
_STYLE = """
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
    background:#fff2d6; color:#14110f; font-family:system-ui,-apple-system,"Segoe UI",sans-serif; padding:24px; box-sizing:border-box; }
  .card { width:100%; max-width:420px; background:#fffdf6; border:3px solid #0a0a0a; border-radius:16px;
    box-shadow:6px 6px 0 0 #0a0a0a; padding:32px; }
  .badge { width:44px; height:44px; border-radius:12px; border:3px solid #0a0a0a; box-shadow:3px 3px 0 0 #0a0a0a;
    background:linear-gradient(135deg,#ff3ea5,#7c3aed); display:flex; align-items:center; justify-content:center;
    font-weight:900; font-size:20px; color:#0a0a0a; transform:rotate(6deg); margin-bottom:16px; }
  h1 { font-size:28px; font-weight:900; letter-spacing:-0.02em; margin:0 0 6px; line-height:1.05; }
  p.sub { color:#4a4038; font-size:14px; margin:0 0 24px; }
  label { display:block; font-size:11px; font-weight:700; letter-spacing:0.1em; text-transform:uppercase;
    color:#4a4038; margin-bottom:6px; }
  input { width:100%; box-sizing:border-box; padding:12px 14px; border:3px solid #0a0a0a; border-radius:12px;
    font-size:15px; margin-bottom:18px; background:#fff2d6; color:#14110f; }
  input:focus { outline:none; box-shadow:2px 2px 0 0 #0a0a0a; }
  button { width:100%; padding:14px; border:3px solid #0a0a0a; border-radius:12px; background:#ffd23f;
    color:#0a0a0a; font-weight:800; font-size:15px; cursor:pointer; box-shadow:4px 4px 0 0 #0a0a0a; }
  button:active { transform:translate(2px,2px); box-shadow:1px 1px 0 0 #0a0a0a; }
  .success-icon { font-size:40px; margin-bottom:12px; }
  .error { color:#d03b3b; font-size:13px; font-weight:700; margin:-10px 0 16px; }
"""


def _page(body: str) -> str:
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <title>Welcome — FreePortalWF</title>
  <style>{_STYLE}</style>
</head>
<body>
  <div class="card">{body}</div>
</body>
</html>"""


def _form_page(error: str | None = None) -> str:
    error_html = f'<div class="error">{error}</div>' if error else ""
    return _page(f"""
    <div class="badge">W</div>
    <h1>You're on the WiFi.<br/>One more step.</h1>
    <p class="sub">Enter your name and phone number to get online.</p>
    {error_html}
    <form method="post" action="/portal/register">
      <label>Name</label>
      <input name="name" required maxlength="128" autofocus autocomplete="name" />
      <label>Phone number</label>
      <input name="phone" required maxlength="32" autocomplete="tel" inputmode="tel" />
      <button type="submit">Connect →</button>
    </form>
    """)


def _success_page() -> str:
    return _page("""
    <div class="success-icon">✅</div>
    <h1>You're connected!</h1>
    <p class="sub">You can close this page and keep browsing.</p>
    """)


@router.get("/portal", response_class=HTMLResponse)
async def portal_form():
    return _form_page()


@router.post("/portal/register", response_class=HTMLResponse)
async def portal_register(
    request: Request,
    name: str = Form(...),
    phone: str = Form(...),
    db: AsyncSession = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    if not client_ip:
        return HTMLResponse(_form_page(error="Couldn't detect your device — try again."), status_code=400)

    device = await devices_service.find_device_by_ip(db, client_ip)
    if device is None:
        return HTMLResponse(
            _form_page(error="Your device isn't associated with this WiFi yet — reconnect and try again."),
            status_code=404,
        )

    if not name.strip() or not phone.strip():
        return HTMLResponse(_form_page(error="Please fill in both fields."), status_code=400)

    await devices_service.authorize_portal(db, device, name, phone)
    return _success_page()


@router.get("/{full_path:path}", response_class=HTMLResponse)
async def portal_catch_all(full_path: str):
    """Unauthorized clients get DNAT-redirected here regardless of which URL
    their browser/OS actually requested (connectivity-check probes, whatever
    homepage they had open, etc.) — so any unmatched path shows the form.
    """
    return _form_page()
