import { z } from 'zod';
import { dateField, frequencyField } from './common';

const dateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
const reminderInput = z.object({ at: dateTime, frequency: frequencyField.nullable().optional(), endsOn: dateField.nullable().optional() });
const recurrenceInput = z.object({ frequency: frequencyField, nextOn: dateField, endsOn: dateField.nullable().optional() });
export const reminderSchema = reminderInput;

export const recurrenceSchema = recurrenceInput.nullable();
