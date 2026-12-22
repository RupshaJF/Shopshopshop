/** Input formats shared by validation schemas and server checks (identical to the legacy rules' regular expressions). */
export const PATTERNS = {
  bdPhone: /^01[3-9][0-9]{8}$/,
  trxId: /^[A-Z0-9]{6,20}$/,
  orderNumber: /^[A-Z0-9]{2,6}-[0-9]{6}-[A-Z0-9]{6}$/,
  couponCode: /^[A-Z0-9-]{3,24}$/,
  slug: /^[a-z0-9]+(-[a-z0-9]+)*$/,
  email: /^[^@ ]+@[^@ ]+[.][^@ ]+$/,
} as const;
