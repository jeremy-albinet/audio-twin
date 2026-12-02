import { z } from "zod";
import { FIRST_JOIN_YEAR, WRAPPED_YEAR } from "./constants";
import { PLATFORM_IDS } from "./contacts";
import { LISTEN_TIMES, SIGNS } from "./types";

const year = z.number().int().min(FIRST_JOIN_YEAR).max(WRAPPED_YEAR);
const month = z.number().int().min(1).max(12);
const optionalText = z
  .string()
  .trim()
  .max(100)
  .nullable()
  .transform((value) => (value ? value : null));

const contactsSchema = z
  .array(
    z.object({
      platform: z.enum(PLATFORM_IDS),
      handle: z.string().trim().min(1).max(200),
      isPreferred: z.boolean(),
    }),
  )
  .min(1, "Add at least one way for your twin to reach you.")
  .max(8);
const noteSchema = z.string().trim().max(140).nullable();

/** What the "Find my twin" flow sends to the server. Cities are ids, resolved server-side. */
export const submissionSchema = z
  .object({
    ocrText: z.string().max(20_000),
    twin: z.object({
      cityId: z.number().int().positive(),
      age: z.number().int().min(13).max(99),
      sign: z.enum(SIGNS),
      listenTime: z.enum(LISTEN_TIMES).nullable(),
      joinYear: year.nullable(),
      joinMonth: month.nullable(),
      artistA: optionalText,
      artistB: optionalText,
      genre: optionalText,
      listeningAgeDecade: z.number().int().min(10).max(90).multipleOf(10).nullable(),
      sharedArtistCount: z.number().int().min(1).max(100).nullable(),
      songTitle: optionalText,
      songArtist: optionalText,
      songPlays: z.number().int().min(1).max(100_000).nullable(),
      lang: z.string().regex(/^[a-z]{2}$/),
    }),
    self: z.object({
      birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      sign: z.enum(SIGNS),
      cityId: z.number().int().positive(),
      joinYear: year.nullable(),
      joinMonth: month.nullable(),
      listenTime: z.enum(LISTEN_TIMES).nullable(),
    }),
    contacts: contactsSchema,
    contactNote: noteSchema,
    autoRevealConsent: z.boolean(),
    privacyConsent: z.literal(true, { error: "Please accept the privacy policy to continue." }),
  })
  .refine((v) => (v.twin.joinYear === null) === (v.twin.joinMonth === null), {
    message: "Pick both the month and the year your twin joined.",
  })
  .refine((v) => (v.self.joinYear === null) === (v.self.joinMonth === null), {
    message: "Pick both the month and the year you joined, or choose Not sure.",
  });

export type SubmissionInput = z.infer<typeof submissionSchema>;

/** Settings: fixing your own details. No birthday keeps the age you have. */
export const selfUpdateSchema = z
  .object({
    birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    sign: z.enum(SIGNS),
    cityId: z.number().int().positive(),
    joinYear: year.nullable(),
    joinMonth: month.nullable(),
    listenTime: z.enum(LISTEN_TIMES).nullable(),
  })
  .refine((v) => (v.joinYear === null) === (v.joinMonth === null), {
    message: "Pick both the month and the year you joined, or choose Not sure.",
  });

export type SelfUpdateInput = z.infer<typeof selfUpdateSchema>;

/** Settings: the contacts your match sees, and your note. */
export const contactsUpdateSchema = z.object({ contacts: contactsSchema, contactNote: noteSchema });

export type ContactsUpdateInput = z.infer<typeof contactsUpdateSchema>;
