import smtplib
from email.message import EmailMessage

import httpx

from app.core.config import get_settings


settings = get_settings()


class OtpDeliveryError(RuntimeError):
    pass


def mask_identifier(identifier: str) -> str:
    if "@" in identifier:
        local, domain = identifier.rsplit("@", 1)
        visible = local[:2] if len(local) > 2 else "*"
        return f"{visible}***@{domain}"
    digits = "".join(ch for ch in identifier if ch.isdigit())
    return f"{digits[:2]}***{digits[-2:]}" if len(digits) >= 4 else "***"


async def send_email_otp(email: str, otp: str) -> None:
    if not all([settings.SMTP_HOST, settings.SMTP_USERNAME, settings.SMTP_PASSWORD, settings.SMTP_FROM_EMAIL]):
        raise OtpDeliveryError("Email OTP delivery is not configured.")
    message = EmailMessage()
    message["Subject"] = "Your ResumeForge AI verification code"
    message["From"] = settings.SMTP_FROM_EMAIL
    message["To"] = email
    message.set_content(f"Your 4-digit ResumeForge AI verification code is {otp}. It expires in 10 minutes.")
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
            if settings.SMTP_USE_TLS:
                smtp.starttls()
            smtp.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            smtp.send_message(message)
    except Exception as exc:
        raise OtpDeliveryError("Could not send the email verification code.") from exc


async def send_sms_otp(phone: str, otp: str) -> None:
    if not all([settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN, settings.TWILIO_FROM_PHONE]):
        raise OtpDeliveryError("SMS OTP delivery is not configured.")
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{settings.TWILIO_ACCOUNT_SID}/Messages.json",
                auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
                data={
                    "From": settings.TWILIO_FROM_PHONE,
                    "To": phone,
                    "Body": f"Your ResumeForge AI verification code is {otp}. It expires in 10 minutes.",
                },
            )
        if response.status_code >= 300:
            raise OtpDeliveryError("Could not send the SMS verification code.")
    except OtpDeliveryError:
        raise
    except Exception as exc:
        raise OtpDeliveryError("Could not send the SMS verification code.") from exc
