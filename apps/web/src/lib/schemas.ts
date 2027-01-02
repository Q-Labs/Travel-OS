import { z } from 'zod';
import { toMinor } from './currency.ts';

/**
 * One schema per stored row shape and per JSON document the app keeps (decision
 * 0006). `types.ts` infers its types from these, so a type and the check that
 * guards it cannot drift apart. The browser and the serverless functions under
 * `api/` import this one file.
 *
 * Old stored documents must keep parsing: a field added later is optional here,
 * and unknown keys are dropped rather than refused.
 */

// ── Vocabulary ───────────────────────────────────────────────────────────────

/** Where a trip sits on the pipeline board. */
export const tripStageSchema = z.enum(['dreaming', 'planning', 'booked', 'upcoming', 'archived']);
/** What kind of trip it is. */
export const tripCategorySchema = z.enum(['family', 'couple', 'solo', 'race', 'friends', 'work']);
/** How a traveler relates to the account's owner. */
export const travelerRelationshipSchema = z.enum(['self', 'spouse', 'child', 'friend']);
/** The kind of thing booked. */
export const bookingCategorySchema = z.enum(['flight', 'lodging', 'transport', 'activity', 'dining', 'other']);
/** How far along a booking is. */
export const bookingStatusSchema = z.enum(['done', 'pending', 'todo', 'parsing', 'needs_review']);
/** Where a booking or inbox item came from. */
export const bookingSourceSchema = z.enum(['gmail', 'email', 'manual', 'api', 'viator', 'extension']);
/** The kinds of nudge the app can show. */
export const insightTypeSchema = z.enum(['stage_stale', 'price_drop', 'passport_expiry', 'packing_reminder', 'weather']);
/** How loudly an insight is shown. */
export const insightSeveritySchema = z.enum(['info', 'warning', 'urgent']);
/** Where a forwarded email is in the inbox. */
export const inboxStatusSchema = z.enum(['parsed', 'parsing', 'needs_review', 'pending_trip']);
/** The kinds of travel document a trip can hold. */
export const documentTypeSchema = z.enum(['passport', 'visa', 'confirmation']);
/** The groups a packing list is sorted into. */
export const packingCategorySchema = z.enum(['clothing', 'documents', 'electronics', 'toiletries', 'other']);

/** A calendar date as Postgres returns a `date` column: `YYYY-MM-DD`. */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date as YYYY-MM-DD');

// ── Documents stored inside `trip_details` ───────────────────────────────────

/** One thing planned for part of an itinerary day. */
export const activitySchema = z.object({
  time: z.string().optional(),
  title: z.string(),
  location: z.string().optional(),
  cost: z.number().optional(),
  duration: z.number().optional(),
});

/** One day of a trip's itinerary. */
export const itineraryDaySchema = z.object({
  day: z.number(),
  date: z.string(),
  summary: z.string(),
  activities: z.array(activitySchema),
});

/**
 * A scheduled time as the ticket prints it, never converted (decision 0008):
 * `2026-09-12T18:35`, or `2026-09-12` when only the day is known, or empty when
 * neither is. `zone` is the place's IANA zone, and null when that is not known,
 * as for an airport that is not in the list.
 */
export const scheduledTimeSchema = z.object({
  local: z.string().regex(
    /^(\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d)?)?$/,
    'Expected a local time as YYYY-MM-DDTHH:MM, a day, or nothing',
  ),
  zone: z.string().nullable(),
});

/** One flight from one airport to the next. `carrier` is the airline's code, such as `TP`, and `number` the digits after it. What the ticket did not say is left out, never guessed. */
export const segmentSchema = z.object({
  id: z.string().min(1),
  carrier: z.string().optional(),
  number: z.string().optional(),
  /** Airport codes. One the airport list does not know is accepted (#74). */
  from: z.string().regex(/^[A-Z]{3}$/, 'Expected an airport code such as LIS'),
  to: z.string().regex(/^[A-Z]{3}$/, 'Expected an airport code such as LIS'),
  departs: scheduledTimeSchema.optional(),
  arrives: scheduledTimeSchema.optional(),
});

/** Something booked for a trip. */
export const bookingSchema = z.object({
  /** What names this booking, whatever its place in the list. Required, unlike other later fields: the database gives one to any booking stored without (#76). */
  id: z.string().min(1),
  category: bookingCategorySchema,
  title: z.string(),
  vendor: z.string().optional(),
  status: bookingStatusSchema,
  cost: z.number(),
  confirmation: z.string().optional(),
  travel_date: z.string().optional(),
  source: bookingSourceSchema.optional(),
  notes: z.string().optional(),
  /** The travelers this booking is for, by traveler id. None means everyone on the trip (`travelersOn`). A traveler on a booking cannot be removed (#135). */
  travelers: z.array(z.string()).optional(),
  /** A flight's segments, in the order they are flown. */
  segments: z.array(segmentSchema).optional(),
  /** When anything but a flight starts and ends, and where it is. */
  start: scheduledTimeSchema.optional(),
  end: scheduledTimeSchema.optional(),
  place: z.string().optional(),
});

/** What is planned for one category of a trip's budget. What was spent on it comes from the expenses (#98). */
export const budgetLineSchema = z.object({
  category: z.string(),
  total: z.number(),
});

/** One line on a trip's packing list. */
export const packingItemSchema = z.object({
  category: packingCategorySchema,
  item: z.string(),
  qty: z.number(),
  packed: z.boolean(),
});

/** A travel document held against a trip. */
export const tripDocumentSchema = z.object({
  type: documentTypeSchema,
  title: z.string(),
  expiry: z.string().nullable().optional(),
});

/** Everything about a trip beyond its card, as the app holds and saves it. */
export const tripDetailSchema = z.object({
  itinerary: z.array(itineraryDaySchema),
  bookings: z.array(bookingSchema),
  budget_breakdown: z.array(budgetLineSchema),
  packing: z.array(packingItemSchema),
  documents: z.array(tripDocumentSchema),
});

// ── The expense ledger (#93) ─────────────────────────────────────────────────

/** A three-letter currency code in capitals, such as `EUR`. */
const currencyCode = z.string().regex(/^[A-Z]{3}$/, 'Expected a currency code such as EUR');

/** An amount for each of the travelers a split names, by traveler id. */
const partsOf = <T extends z.ZodType>(amount: T) =>
  z.record(z.string(), amount).refine((parts) => Object.keys(parts).length > 0, 'Expected at least one traveler');

/**
 * How one expense is shared: `equal` between the travelers listed, by `shares`
 * (someone covering two others has three), or by `exact` amounts in the
 * expense's own currency. It is stored inside the expense's row, so an expense
 * and its split are saved in one write.
 */
export const expenseSplitSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('equal'),
    among: z.array(z.string()).min(1, 'Expected at least one traveler')
      .refine((ids) => new Set(ids).size === ids.length, 'Expected each traveler once'),
  }),
  z.object({ type: z.literal('shares'), parts: partsOf(z.number().int().positive()) }),
  z.object({ type: z.literal('exact'), parts: partsOf(z.number().nonnegative()) }),
]);

/**
 * One expense on a trip. `opening` entries were carried over from what was typed
 * before expenses were tracked; only those may have no payer and no split, and
 * then they count toward spent and stay out of balances. `home_amount` is the
 * amount in `home_currency` (the trip's own), worked out once from `rate`, the
 * units of home currency one unit of `currency` bought on `rate_date`. All three
 * are null when there was no rate (decision 0009).
 */
export const expenseSchema = z.object({
  // Any UUID, not only a random one: opening entries get theirs from a hash.
  id: z.guid(),
  trip_id: z.string(),
  kind: z.enum(['expense', 'opening']),
  description: z.string().trim().min(1, 'Expected a description'),
  amount: z.number().positive(),
  currency: currencyCode,
  spent_on: isoDate,
  category: z.string().min(1),
  payer_id: z.string().nullable(),
  split: expenseSplitSchema.nullable(),
  home_amount: z.number().nonnegative().nullable(),
  home_currency: currencyCode,
  rate: z.number().positive().nullable(),
  rate_date: isoDate.nullable(),
  from_booking: z.boolean(),
}).superRefine((e, ctx) => {
  const refuse = (path: string[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  if ((e.payer_id === null) !== (e.split === null)) refuse(['payer_id'], 'Expected a payer and a split, or neither');
  else if (e.payer_id === null && e.kind !== 'opening') refuse(['payer_id'], 'Expected who paid');
  if (e.split?.type === 'exact') {
    const assigned = Object.values(e.split.parts).reduce((sum, part) => sum + toMinor(part, e.currency), 0);
    if (assigned !== toMinor(e.amount, e.currency)) refuse(['split', 'parts'], 'Expected amounts that add up to the total');
  }
  const conversion = [e.home_amount, e.rate, e.rate_date].filter((v) => v !== null).length;
  const whole = e.currency === e.home_currency
    ? e.home_amount === e.amount && conversion === 1
    : conversion === 0 || conversion === 3;
  if (!whole) refuse(['home_amount'], 'Expected a home amount with its rate and date, or none of them');
});

/** A payment one traveler made another to settle up. A record only: the app never moves money. */
export const settlementSchema = z.object({
  id: z.guid(),
  trip_id: z.string(),
  from_traveler: z.string(),
  to_traveler: z.string(),
  amount: z.number().positive(),
  currency: currencyCode,
  paid_on: isoDate,
}).refine((s) => s.from_traveler !== s.to_traveler, { path: ['to_traveler'], message: 'Expected two different travelers' });

/** What Claude read out of a forwarded email, stored in `inbox_items.parsed`. */
export const parsedInboxSchema = z.object({
  type: bookingCategorySchema,
  title: z.string(),
  dates: z.string(),
  cost: z.number(),
  /** The currency `cost` is in, when the email said. It need not be the trip's. */
  currency: currencyCode.optional(),
  confirmation: z.string().nullable(),
  note: z.string().optional(),
  /** The names on the ticket, as printed. */
  passengers: z.array(z.string()).optional(),
  /** A flight's segments (#83). A time the email did not give is empty. */
  segments: z.array(segmentSchema).optional(),
});

// ── Domain objects, as the app holds and saves them ──────────────────────────

/** A trip on the pipeline. */
export const tripSchema = z.object({
  id: z.string(),
  destination: z.string(),
  region: z.string(),
  country: z.string(),
  stage: tripStageSchema,
  categories: z.array(tripCategorySchema),
  start_date: isoDate.nullable(),
  end_date: isoDate.nullable(),
  date_approx: z.string().nullable(),
  budget_total: z.number(),
  budget_currency: z.string(),
  travelers: z.array(z.string()),
  cover: z.object({ hue: z.number(), label: z.string() }),
  notes: z.string(),
  nights: z.number(),
  stage_changed_at: z.string().optional(),
  created_days_ago: z.number().optional(),
  daysInStage: z.number().optional(),
});

/** A person who can go on a trip. */
export const travelerSchema = z.object({
  id: z.string(),
  name: z.string(),
  relationship: travelerRelationshipSchema,
  initials: z.string(),
});

/** A nudge about a trip. */
export const insightSchema = z.object({
  id: z.string(),
  trip_id: z.string(),
  type: insightTypeSchema,
  severity: insightSeveritySchema,
  title: z.string(),
  body: z.string(),
});

/** A forwarded email in the inbox, with what was parsed from it. */
export const inboxItemSchema = z.object({
  id: z.string(),
  source: bookingSourceSchema,
  vendor: z.string(),
  subject: z.string(),
  from: z.string(),
  received_ago: z.string(),
  status: inboxStatusSchema,
  parsed: parsedInboxSchema.nullable(),
  suggested_trip: z.string().optional(),
  suggested_confidence: z.number().optional(),
  note: z.string().optional(),
});

/** A service listed on the Integrations screen. Not stored; it lives in code. */
export const integrationSchema = z.object({
  key: z.string(),
  name: z.string(),
  desc: z.string(),
  status: z.enum(['active', 'email-only', 'available']),
  meta: z.string().nullable(),
});

// ── Rows, as Postgres returns them ───────────────────────────────────────────

/** A nullable column, read as an absent value (`undefined`) when it is null. */
const nullToUndefined = <T extends z.ZodType>(inner: T) =>
  inner.nullish().transform((v) => v ?? undefined);

/** A `trips` row. The two flat cover columns fold into `cover`; null optional columns read as absent. */
export const tripRowSchema = z
  .object({
    id: z.string(),
    destination: z.string(),
    region: z.string(),
    country: z.string(),
    stage: tripStageSchema,
    categories: z.array(tripCategorySchema),
    start_date: isoDate.nullable(),
    end_date: isoDate.nullable(),
    date_approx: z.string().nullable(),
    budget_total: z.number(),
    budget_currency: z.string(),
    travelers: z.array(z.string()),
    cover_hue: z.number(),
    cover_label: z.string(),
    notes: z.string(),
    nights: z.number(),
    stage_changed_at: nullToUndefined(z.string()),
    created_days_ago: nullToUndefined(z.number()),
    days_in_stage: nullToUndefined(z.number()),
  })
  .transform(({ cover_hue, cover_label, days_in_stage, ...rest }) => ({
    ...rest,
    cover: { hue: cover_hue, label: cover_label },
    daysInStage: days_in_stage,
  }));

/** A `travelers` row. */
export const travelerRowSchema = travelerSchema;

/** An `insights` row. Bookkeeping columns such as `user_id` and `dismissed_at` are dropped. */
export const insightRowSchema = insightSchema;

/** An `inbox_items` row. `from_address` becomes `from`; a null vendor reads as an empty one. */
export const inboxItemRowSchema = z
  .object({
    id: z.string(),
    source: bookingSourceSchema,
    vendor: z.string().nullish(),
    subject: z.string(),
    from_address: z.string(),
    received_ago: z.string(),
    status: inboxStatusSchema,
    parsed: parsedInboxSchema.nullable(),
    suggested_trip: nullToUndefined(z.string()),
    suggested_confidence: nullToUndefined(z.number()),
    note: nullToUndefined(z.string()),
  })
  .transform(({ from_address, vendor, ...rest }) => ({
    ...rest,
    vendor: vendor ?? '',
    from: from_address,
  }));
