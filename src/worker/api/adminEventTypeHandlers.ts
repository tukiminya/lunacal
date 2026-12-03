import { Effect } from "effect"
import { normalizeDurationOptions } from "../../shared/duration.ts"
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors.ts"
import type {
  CreateEventTypePayload,
  ReorderEventTypesPayload,
  UpdateEventTypePayload
} from "../../shared/schemas.ts"
import {
  dbCountBookingsForEventType,
  dbCreateEventType,
  dbDeleteEventType,
  dbGetAvailabilityScheduleById,
  dbGetDefaultAvailabilityScheduleId,
  dbGetEventTypeById,
  dbGetEventTypeBySlug,
  dbListEventTypes,
  dbReorderEventTypes,
  dbUpdateEventType
} from "../db/repository.ts"
import {
  normalizeAndValidateLocation,
  SLUG_REGEX,
  validateEventTypeNumbers
} from "./adminValidation.ts"

export const handleCreateEventType = (payload: CreateEventTypePayload) =>
  Effect.gen(function* () {
    const slug = payload.slug.trim().toLowerCase()
    const title = payload.title.trim()
    const description = payload.description.trim()
    const locationType = payload.locationType

    if (!SLUG_REGEX.test(slug) || slug.length > 80) {
      return yield* new BadRequestError({
        message: "URLスラッグは半角英小文字・数字・ハイフンのみで入力してください。"
      })
    }
    if (!title || title.length > 120) {
      return yield* new BadRequestError({
        message: "タイトルを1〜120文字で入力してください。"
      })
    }

    const locResult = normalizeAndValidateLocation(locationType, payload.location)
    if (!locResult.ok) {
      return yield* new BadRequestError({ message: locResult.message })
    }

    const numError = validateEventTypeNumbers(payload)
    if (numError) {
      return yield* new BadRequestError({ message: numError })
    }

    const durationOptRes = normalizeDurationOptions(payload.durationOptions)
    if (!durationOptRes.ok) {
      return yield* new BadRequestError({ message: durationOptRes.message })
    }
    if (
      durationOptRes.options.length >= 2 &&
      !durationOptRes.options.includes(payload.durationMinutes)
    ) {
      return yield* new BadRequestError({
        message: "デフォルト所要時間は選択可能な所要時間リストに含めてください。"
      })
    }

    const existing = yield* dbGetEventTypeBySlug(slug)
    if (existing) {
      return yield* new ConflictError({
        message: `スラッグ "${slug}" はすでに使用されています。`
      })
    }

    const scheduleId = payload.availabilityScheduleId?.trim()
      ? payload.availabilityScheduleId.trim()
      : yield* dbGetDefaultAvailabilityScheduleId()
    const schedule = yield* dbGetAvailabilityScheduleById(scheduleId)
    if (!schedule) {
      return yield* new BadRequestError({
        message: "指定された受付時間スケジュールが見つかりません。"
      })
    }

    return yield* dbCreateEventType({
      slug,
      title,
      description,
      durationMinutes: payload.durationMinutes,
      durationOptions: durationOptRes.options,
      slotIntervalMinutes: payload.slotIntervalMinutes,
      bufferBeforeMinutes: payload.bufferBeforeMinutes,
      bufferAfterMinutes: payload.bufferAfterMinutes,
      minNoticeMinutes: payload.minNoticeMinutes,
      maxDaysAhead: payload.maxDaysAhead,
      locationType,
      location: locResult.location,
      allowWeekends: payload.allowWeekends,
      requiresApproval: payload.requiresApproval,
      availabilityScheduleId: schedule.id,
      isActive: payload.isActive
    })
  })

export const handleUpdateEventType = (id: string, payload: UpdateEventTypePayload) =>
  Effect.gen(function* () {
    const existing = yield* dbGetEventTypeById(id)
    if (!existing) {
      return yield* new NotFoundError({
        message: "指定された予約メニューが見つかりません。"
      })
    }

    const nextSlug = payload.slug !== undefined ? payload.slug.trim().toLowerCase() : existing.slug
    const nextTitle = payload.title !== undefined ? payload.title.trim() : existing.title
    const nextLocationType = payload.locationType ?? existing.locationType
    const rawLocation = payload.location !== undefined ? payload.location : existing.location

    if (!SLUG_REGEX.test(nextSlug) || nextSlug.length > 80) {
      return yield* new BadRequestError({
        message: "URLスラッグは半角英小文字・数字・ハイフンのみで入力してください。"
      })
    }
    if (!nextTitle || nextTitle.length > 120) {
      return yield* new BadRequestError({
        message: "タイトルを1〜120文字で入力してください。"
      })
    }

    const locResult = normalizeAndValidateLocation(nextLocationType, rawLocation)
    if (!locResult.ok) {
      return yield* new BadRequestError({ message: locResult.message })
    }

    const mergedNumbers = {
      durationMinutes: payload.durationMinutes ?? existing.durationMinutes,
      slotIntervalMinutes: payload.slotIntervalMinutes ?? existing.slotIntervalMinutes,
      bufferBeforeMinutes: payload.bufferBeforeMinutes ?? existing.bufferBeforeMinutes,
      bufferAfterMinutes: payload.bufferAfterMinutes ?? existing.bufferAfterMinutes,
      minNoticeMinutes: payload.minNoticeMinutes ?? existing.minNoticeMinutes,
      maxDaysAhead: payload.maxDaysAhead ?? existing.maxDaysAhead
    }
    const numError = validateEventTypeNumbers(mergedNumbers)
    if (numError) {
      return yield* new BadRequestError({ message: numError })
    }

    const durationOptRes = normalizeDurationOptions(
      payload.durationOptions !== undefined ? payload.durationOptions : existing.durationOptions
    )
    if (!durationOptRes.ok) {
      return yield* new BadRequestError({ message: durationOptRes.message })
    }
    if (
      durationOptRes.options.length >= 2 &&
      !durationOptRes.options.includes(mergedNumbers.durationMinutes)
    ) {
      return yield* new BadRequestError({
        message: "デフォルト所要時間は選択可能な所要時間リストに含めてください。"
      })
    }

    if (nextSlug !== existing.slug) {
      const conflict = yield* dbGetEventTypeBySlug(nextSlug)
      if (conflict && conflict.id !== existing.id) {
        return yield* new ConflictError({
          message: `スラッグ "${nextSlug}" はすでに使用されています。`
        })
      }
    }

    let nextScheduleId = existing.availabilityScheduleId
    if (payload.availabilityScheduleId !== undefined) {
      const candidateId = payload.availabilityScheduleId.trim()
      const sched = yield* dbGetAvailabilityScheduleById(candidateId)
      if (!sched) {
        return yield* new BadRequestError({
          message: "指定された受付時間スケジュールが見つかりません。"
        })
      }
      nextScheduleId = sched.id
    }

    return yield* dbUpdateEventType(existing, {
      ...payload,
      slug: nextSlug,
      title: nextTitle,
      description: payload.description?.trim(),
      durationOptions: durationOptRes.options,
      locationType: nextLocationType,
      location: locResult.location,
      availabilityScheduleId: nextScheduleId
    })
  })

export const handleReorderEventTypes = (payload: ReorderEventTypesPayload) =>
  Effect.gen(function* () {
    const existingList = yield* dbListEventTypes()
    const existingIds = new Set(existingList.map((et) => et.id))
    const seen = new Set<string>()
    const normalizedIds: Array<string> = []

    for (const rawId of payload.ids) {
      const id = rawId.trim()
      if (!id || seen.has(id) || !existingIds.has(id)) {
        return yield* new BadRequestError({
          message: "並び替え対象の予約メニュー ID が不正です。"
        })
      }
      seen.add(id)
      normalizedIds.push(id)
    }

    // Preserve any event types not included in payload at the end in their existing order
    for (const et of existingList) {
      if (!seen.has(et.id)) {
        normalizedIds.push(et.id)
      }
    }

    return yield* dbReorderEventTypes(normalizedIds)
  })

export const handleDeleteEventType = (id: string) =>
  Effect.gen(function* () {
    const existing = yield* dbGetEventTypeById(id)
    if (!existing) {
      return yield* new NotFoundError({
        message: "指定された予約メニューが見つかりません。"
      })
    }
    const bookingCount = yield* dbCountBookingsForEventType(id)
    if (bookingCount > 0) {
      return yield* new ConflictError({
        message:
          "この予約メニューには過去の予約履歴があるため削除できません。受付を停止する場合は非公開に切り替えてください。"
      })
    }
    yield* dbDeleteEventType(id)
    return { deleted: true }
  })
