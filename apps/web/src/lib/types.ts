import type { z } from 'zod';
import type * as S from './schemas.ts';

/**
 * The app's types are inferred from the zod schemas in `schemas.ts`, so a type
 * and the check that guards it are one definition (decision 0006).
 */

/** Where a trip sits on the pipeline board, from a loose idea to done. Every stage but `archived` is a board column; archived trips are on the Archive page. */
export type TripStage = z.infer<typeof S.tripStageSchema>;

/** What kind of trip it is. A trip can have several, and the sidebar filters the pipeline by them. */
export type TripCategory = z.infer<typeof S.tripCategorySchema>;

/** How a traveler relates to the person whose account it is. */
export type TravelerRelationship = z.infer<typeof S.travelerRelationshipSchema>;

/** The kind of thing booked. It decides a booking's icon, and it is what the parser reads out of a forwarded email. */
export type BookingCategory = z.infer<typeof S.bookingCategorySchema>;

/** How far along a booking is. The trip page lets the user move a booking between statuses. */
export type BookingStatus = z.infer<typeof S.bookingStatusSchema>;

/** Where a booking or inbox item came from. `gmail`, `extension` and `viator` name integrations that are not built (#138, #140, #141). */
export type BookingSource = z.infer<typeof S.bookingSourceSchema>;

/** The kinds of nudge the app can show. The insights job generates all but `price_drop`, which nothing produces and which #137 removes from what the app shows. */
export type InsightType = z.infer<typeof S.insightTypeSchema>;

/** How loudly an insight is shown. */
export type InsightSeverity = z.infer<typeof S.insightSeveritySchema>;

/** Where a forwarded email is in the inbox: being read, read, needing a person to check it, or waiting to be filed under a trip. */
export type InboxStatus = z.infer<typeof S.inboxStatusSchema>;

/** How an integration connects: `active` works now, `email-only` works by forwarding the confirmation to the inbox, `available` is listed but not set up. */
export type IntegrationStatus = Integration['status'];

/** The kinds of travel document a trip can hold. Passport expiry is what the insights job watches. */
export type DocumentType = z.infer<typeof S.documentTypeSchema>;

/** The groups a packing list is sorted into. */
export type PackingCategory = z.infer<typeof S.packingCategorySchema>;

/** A person who can go on a trip. A trip lists its travelers by `id`. */
export type Traveler = z.infer<typeof S.travelerSchema>;

/** A trip on the pipeline. Dates are `YYYY-MM-DD` strings, and `date_approx` is a free-text stand-in (such as "Later") for a trip with no dates yet. `cover` gives the card its colour. */
export type Trip = z.infer<typeof S.tripSchema>;

/** One thing planned for part of an itinerary day. Everything but the title is optional. */
export type Activity = z.infer<typeof S.activitySchema>;

/** One day of a trip's itinerary: its number and date, a one-line summary and the activities planned. */
export type ItineraryDay = z.infer<typeof S.itineraryDaySchema>;

/** Something booked for a trip, such as a flight, a stay or a table. `confirmation` is the vendor's reference and `source` says how the booking got here. */
export type Booking = z.infer<typeof S.bookingSchema>;

/** One category in a trip's budget: what is planned (`total`) against what has been spent. */
export type BudgetLine = z.infer<typeof S.budgetLineSchema>;

/** One line on a trip's packing list: what it is, how many to take and whether it is packed yet. */
export type PackingItem = z.infer<typeof S.packingItemSchema>;

/** A travel document held against a trip. `expiry` is what the passport warning reads. */
export type TripDocument = z.infer<typeof S.tripDocumentSchema>;

/** How one traveler stands in a trip's shared costs: what they paid against their share. The settle-up figures are worked out from the difference. */
export type TripSplit = z.infer<typeof S.tripSplitSchema>;

/** Everything about a trip beyond its card: itinerary, bookings, budget lines, packing, documents and, optionally, how costs split. It is loaded and saved apart from `Trip`. */
export type TripDetail = z.infer<typeof S.tripDetailSchema>;

/** How one expense is shared between travelers: equally, by share, or by exact amounts. */
export type ExpenseSplit = z.infer<typeof S.expenseSplitSchema>;

/** One expense on a trip: who paid, how it is split, the amount in the currency paid and, when there was a rate, in the trip's own. */
export type Expense = z.infer<typeof S.expenseSchema>;

/** A payment recorded between two travelers to settle up. The app never moves money. */
export type Settlement = z.infer<typeof S.settlementSchema>;

/** A nudge about a trip, such as a passport about to expire. The insights job generates them and the user can dismiss one. */
export type Insight = z.infer<typeof S.insightSchema>;

/** What Claude read out of a forwarded email: what was booked, when, for how much and the confirmation code, if the email has one. */
export type ParsedInbox = z.infer<typeof S.parsedInboxSchema>;

/** A forwarded email in the inbox, with what was parsed from it. `suggested_trip` and `suggested_confidence` (0 to 1) are the parser's guess at which trip it belongs to. */
export type InboxItem = z.infer<typeof S.inboxItemSchema>;

/** A service listed on the Integrations screen: its name, what it does for the user and how it connects. `meta` is optional extra detail, such as the calendar feed's path. */
export type Integration = z.infer<typeof S.integrationSchema>;
