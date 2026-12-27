const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^\+?\d{10,15}$/;

export function normalizePhone(value) {
  return String(value || '').replace(/[\s\-()]/g, '');
}

export function isValidEmail(value) {
  return EMAIL_REGEX.test(String(value || '').trim());
}

export function isValidMobile(value) {
  return PHONE_REGEX.test(normalizePhone(value));
}

export function detectIdentifierType(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return null;
  }
  if (isValidEmail(trimmed)) {
    return 'email';
  }
  if (isValidMobile(trimmed)) {
    return 'phone';
  }
  return null;
}

export function validateEmail(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return 'Please enter your email address.';
  }
  if (!isValidEmail(trimmed)) {
    return 'Please enter a valid email address.';
  }
  return '';
}

export function validateIdentifier(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return 'Please enter your email address.';
  }
  if (!isValidEmail(trimmed)) {
    return 'Enter a valid email address for Firebase login.';
  }
  return '';
}

export function validatePassword(value) {
  if (!value) {
    return 'Please enter your password.';
  }
  if (value.length < 6) {
    return 'Password must be at least 6 characters long.';
  }
  return '';
}

export function validateLoginForm({ email, password }) {
  const emailError = validateEmail(email);
  const passwordError = validatePassword(password);
  return {
    emailError,
    passwordError,
    isValid: !emailError && !passwordError,
  };
}

export function validateCustomerForm({ name, phone, address }) {
  const errors = {};
  if (!String(name || '').trim()) {
    errors.name = 'Customer name is required.';
  }
  if (!String(phone || '').trim()) {
    errors.phone = 'Mobile number is required.';
  } else if (!isValidMobile(phone)) {
    errors.phone = 'Enter a valid 10–15 digit mobile number.';
  }
  if (!String(address || '').trim()) {
    errors.address = 'Address is required.';
  }
  return {
    errors,
    isValid: Object.keys(errors).length === 0,
  };
}
