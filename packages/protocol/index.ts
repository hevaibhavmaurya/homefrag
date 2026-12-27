import { shirts } from '../tracking/shirt.ts'
import { z } from 'zod'
import { GUNS } from '../content/index.ts'
const coord = z.number().min(-40).max(40),
  unit = z.number().min(0).max(1)
const xyz = z.tuple([coord, coord, coord])
export const action = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('loadout'),
    weapon: z
      .number()
      .int()
      .min(0)
      .max(GUNS.length - 1),
  }),
  z.object({
    type: z.literal('ready'),
    automatic: z.boolean().optional(),
    shirt: z.enum(shirts).optional(),
    baseline: z.number().min(0.4).max(40).optional(),
    mode: z.enum(['range', 'room', 'camera']),
    weapon: z
      .number()
      .int()
      .min(0)
      .max(GUNS.length - 1),
  }),
  z.object({
    type: z.literal('pose'),
    p: xyz,
    dir: xyz.refine((v) => Math.abs(Math.hypot(...v) - 1) < 0.01),
  }),
  z.object({ type: z.literal('swap'), seat: z.number().int().min(0).max(5) }),
  z.object({ type: z.literal('again') }),
  z.object({
    type: z.literal('cover'),
    walls: z.array(z.tuple([xyz, xyz])).max(16),
  }),
  z.object({ type: z.literal('pickup') }),
  z.object({ type: z.literal('lost') }),
  z.object({ type: z.literal('frag') }),
  z.object({ type: z.literal('timeout'), active: z.boolean() }),
  z.object({
    type: z.literal('sightings'),
    players: z
      .array(
        z.object({
          seat: z.number().int().min(0).max(5),
          x: z.number().min(-24).max(24),
          z: z.number().min(0.5).max(12),
        }),
      )
      .max(5),
  }),
  z.object({
    type: z.literal('cast'),
    kind: z.enum(['frag', 'smoke']),
    target: z.number().int().min(-1).max(5),
    range: z.number().min(0.5).max(12),
    travel: z.number().min(1).max(7),
    age: z.number().min(0).max(10000),
  }),
  z.object({ type: z.literal('reload') }),
  z.object({ type: z.literal('leave') }),
  z.object({
    type: z.literal('fire'),
    shirt: z.enum(shirts).optional(),
    x: unit,
    y: unit,
    age: z.number().min(0).max(10000),
    depth: coord,
    seen: z.number().optional(),
    targetIndex: z.number().int().min(0).max(5).optional(),
    zone: z.enum(['miss', 'head', 'chest', 'limb']),
  }),
])
export type Action = z.infer<typeof action>
