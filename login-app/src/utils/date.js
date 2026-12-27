const MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const BILLING_MONTH_REGEX = /^(\d{4})-(\d{2})$/;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function toISODateLocal(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getTodayISODate() {
  return toISODateLocal(new Date());
}

export function getCurrentBillingMonth() {
  return getTodayISODate().slice(0, 7);
}

export function getBillingMonthFromDate(isoDate) {
  return String(isoDate || '').slice(0, 7);
}

export function isValidISODate(value) {
  const match = ISO_DATE_REGEX.exec(String(value || '').trim());
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const check = new Date(year, month - 1, day);
  return (
    check.getFullYear() === year &&
    check.getMonth() === month - 1 &&
    check.getDate() === day
  );
}

export function isValidBillingMonth(value) {
  const match = BILLING_MONTH_REGEX.exec(String(value || '').trim());
  if (!match) {
    return false;
  }
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

export function shiftISODate(isoDate, deltaDays) {
  if (!isValidISODate(isoDate)) {
    return getTodayISODate();
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + deltaDays);
  return toISODateLocal(date);
}

export function shiftBillingMonth(billingMonth, deltaMonths) {
  if (!isValidBillingMonth(billingMonth)) {
    return getCurrentBillingMonth();
  }
  const [y, m] = billingMonth.split('-').map(Number);
  const date = new Date(y, m - 1 + deltaMonths, 1);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function formatIndianDate(isoDate) {
  if (!isValidISODate(isoDate)) {
    return isoDate || '-';
  }
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function formatIndianDateReadable(isoDate) {
  if (!isValidISODate(isoDate)) {
    return isoDate || '-';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${pad2(d)} ${MONTHS_SHORT[m - 1]} ${y}`;
}

export function formatBillingMonthLabel(billingMonth) {
  if (!isValidBillingMonth(billingMonth)) {
    return billingMonth || '-';
  }
  const [y, m] = billingMonth.split('-').map(Number);
  return `${MONTHS_FULL[m - 1]} ${y}`;
}

export function isToday(isoDate) {
  return isoDate === getTodayISODate();
}

export function getMonthDateRange(billingMonth) {
  const safeMonth = isValidBillingMonth(billingMonth)
    ? billingMonth
    : getCurrentBillingMonth();
  const [y, m] = safeMonth.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    fromDate: `${y}-${pad2(m)}-01`,
    toDate: `${y}-${pad2(m)}-${pad2(lastDay)}`,
  };
}

