import { whatsAppLinkNumber } from './format';

export function redirectWhatsAppMessage(
  popup: Window | null,
  phone: string,
  message: string,
): boolean {
  const number = whatsAppLinkNumber(phone);
  if (!popup || !number || !message) {
    popup?.close();
    return false;
  }

  popup.location.href = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
  return true;
}
