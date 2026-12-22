import type { Tone } from './orders';

export const TICKET_STATUS_IDS = ['open', 'answered', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUS_IDS)[number];

/** Customers create "open"; staff set "answered" / "closed"; a customer reply re-opens the ticket. */
export const TICKET_STATUS: Record<TicketStatus, { label: string; bn: string; tone: Tone }> = {
  open: { label: 'Open', bn: 'খোলা', tone: 'warn' },
  answered: { label: 'Answered', bn: 'উত্তর দেওয়া', tone: 'info' },
  closed: { label: 'Closed', bn: 'বন্ধ', tone: 'neutral' },
};

export const TICKET_PRIORITY_IDS = ['normal', 'high', 'urgent'] as const;
export type TicketPriority = (typeof TICKET_PRIORITY_IDS)[number];

/** Staff-assigned priority (customers always create "normal"). The open queue lists urgent first. */
export const TICKET_PRIORITY: Record<
  TicketPriority,
  { label: string; bn: string; tone: Tone; rank: number }
> = {
  normal: { label: 'Normal', bn: 'সাধারণ', tone: 'neutral', rank: 0 },
  high: { label: 'High', bn: 'উচ্চ', tone: 'warn', rank: 1 },
  urgent: { label: 'Urgent', bn: 'জরুরি', tone: 'bad', rank: 2 },
};
