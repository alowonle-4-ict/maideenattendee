import { MessageCircle } from "lucide-react";

const WHATSAPP_URL = "https://wa.me/2348099449638?text=Hello%20MaideenAttendee%2C%20I%20need%20help.";

export function WhatsAppChat() {
  return (
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with MaideenAttendee on WhatsApp"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-[#1fba59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366] focus-visible:ring-offset-2"
    >
      <MessageCircle className="h-5 w-5" />
      <span>Chat with us</span>
    </a>
  );
}
