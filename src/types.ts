import { z } from '@hono/zod-openapi';

export interface Environment extends CloudflareBindings {}

export const HelloWorldSchema = z
  .object({
    text: z.string(),
  })
  .openapi('User');
