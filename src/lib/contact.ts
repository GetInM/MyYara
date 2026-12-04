export interface ContactInquiryInput {
  name: string;
  email: string;
  topic: string;
  message: string;
  category?: string;
  serviceId?: string;
  serviceName?: string;
  askingPriceEtb?: string;
}

export type ContactInquiryStatus = 'new' | 'reviewed' | 'approved';

export interface ContactInquiryRecord extends ContactInquiryInput {
  inquiryId: string;
  createdAt: number;
  status?: ContactInquiryStatus;
}

export const CONTACT_TOPICS = [
  'Sell or List a Product in Category',
  'Custom Service Booking Inquiry',
  'Software & Custom Boilerplates',
  'Team Licensing & Bulk Seats',
  'Order & Payment Support',
  'General Inquiry',
] as const;

export function validateContactInquiry(
  input: Partial<ContactInquiryInput>
): Record<string, string> {
  const errors: Record<string, string> = {};

  const name = (input.name ?? '').trim();
  if (name.length < 2) {
    errors.name = 'Please enter your name (at least 2 characters).';
  } else if (name.length > 100) {
    errors.name = 'Name must be 100 characters or fewer.';
  }

  const email = (input.email ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Please enter a valid email address.';
  }

  const topic = (input.topic ?? '').trim();
  if (!topic) {
    errors.topic = 'Please select an inquiry topic.';
  }

  const message = (input.message ?? '').trim();
  if (message.length < 10) {
    errors.message = 'Please enter a message of at least 10 characters.';
  } else if (message.length > 2000) {
    errors.message = 'Message must be 2,000 characters or fewer.';
  }

  return errors;
}
