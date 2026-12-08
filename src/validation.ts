const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function validatePhone(phone: string): string | null {
  const cleaned = phone.trim();
  if (!cleaned) return null; // optional
  const digits = cleaned.replace(/[\s\-+()]/g, '');
  if (!/^\d{10,13}$/.test(digits)) {
    return 'Enter a valid 10-digit phone number (or leave blank).';
  }
  return null;
}

export function validateGstin(gstin: string): string | null {
  const cleaned = gstin.trim().toUpperCase();
  if (!cleaned) return null; // optional
  if (!GSTIN_REGEX.test(cleaned)) {
    return 'Enter a valid 15-character GSTIN (e.g. 33BSLPS7412L1ZA) or leave blank.';
  }
  return null;
}

export function validateCustomerForm(input: {
  name: string;
  phone: string;
  gst_number: string;
  credit_limit: number;
  opening_balance: number;
}): string | null {
  if (!input.name.trim()) return 'Contact person / Customer name is required.';
  const phoneErr = validatePhone(input.phone);
  if (phoneErr) return phoneErr;
  const gstErr = validateGstin(input.gst_number);
  if (gstErr) return gstErr;
  if (!Number.isFinite(input.credit_limit) || input.credit_limit < 0) {
    return 'Credit limit must be zero or more.';
  }
  if (!Number.isFinite(input.opening_balance)) {
    return 'Enter a valid opening balance.';
  }
  return null;
}

export function validateSupplierForm(input: {
  name: string;
  phone: string;
  gst_number: string;
  opening_balance: number;
}): string | null {
  if (!input.name.trim()) return 'Contact person / Supplier name is required.';
  const phoneErr = validatePhone(input.phone);
  if (phoneErr) return phoneErr;
  const gstErr = validateGstin(input.gst_number);
  if (gstErr) return gstErr;
  if (!Number.isFinite(input.opening_balance)) {
    return 'Enter a valid opening balance.';
  }
  return null;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function validateEmail(email: string): string | null {
  const cleaned = email.trim();
  if (!cleaned) return null;
  if (!EMAIL_REGEX.test(cleaned)) return 'Enter a valid email address (or leave blank).';
  return null;
}

export function validatePan(pan: string): string | null {
  const cleaned = pan.trim().toUpperCase();
  if (!cleaned) return null;
  if (!PAN_REGEX.test(cleaned)) return 'Enter a valid 10-character PAN (e.g. ABCDE1234F) or leave blank.';
  return null;
}
