import { and, eq } from 'drizzle-orm'
import { modelIdSchema, modelKeySchema, type ModelAccess, type SaveModelAccessRequest } from '../../shared/api.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { modelAccess, type ReasoningEffort } from '../persistence/schema.js'
import type { Retrieval } from '../upstream/retrieval.js'
import { checkKeyAndModel, type CheckFailure, type ReasoningEfforts } from './openrouter.js'

const SINGLETON_ID = 1

const SHOWN_KEY_CHARACTERS = 4

export type SaveRefusal = 'invalid_model_key' | 'invalid_model_id' | 'model_key_required' | CheckFailure

export type SaveOutcome =
  | { readonly ok: true; readonly access: ModelAccess }
  | { readonly ok: false; readonly reason: SaveRefusal }

export interface HeldModelAccess {
  readonly key: string
  readonly model: string
  readonly gistEffort: ReasoningEffort | null
  readonly sortingEffort: ReasoningEffort | null
}

interface CheckedModelAccess {
  readonly key: string
  readonly model: string
  readonly efforts: ReasoningEfforts
}

export class ModelAccessService {
  readonly #db: DrizzleDatabase
  readonly #retrieval: Retrieval

  constructor({ db, retrieval }: { readonly db: DrizzleDatabase; readonly retrieval: Retrieval }) {
    this.#db = db
    this.#retrieval = retrieval
  }

  shown(): ModelAccess {
    const held = this.held()
    return held === undefined
      ? { kind: 'unconfigured' }
      : { kind: 'configured', keyEnding: held.key.slice(-SHOWN_KEY_CHARACTERS), model: held.model }
  }

  async save(request: SaveModelAccessRequest): Promise<SaveOutcome> {
    const model = modelIdSchema.safeParse(request.model)
    if (!model.success) return { ok: false, reason: 'invalid_model_id' }

    const replacesKey = request.key !== undefined
    const candidate = replacesKey ? request.key : this.held()?.key
    if (candidate === undefined) return { ok: false, reason: 'model_key_required' }
    const key = modelKeySchema.safeParse(candidate)
    if (!key.success) return { ok: false, reason: 'invalid_model_key' }

    const checked = await checkKeyAndModel(this.#retrieval, key.data, model.data)
    if (!checked.ok) return checked

    const access = { key: key.data, model: model.data, efforts: checked.efforts }
    if (replacesKey) this.#store(access)
    else if (!this.#changeModel(access)) return { ok: false, reason: 'model_key_required' }
    return { ok: true, access: this.shown() }
  }

  remove(): void {
    this.#db.delete(modelAccess).run()
  }

  held(): HeldModelAccess | undefined {
    return this.#db
      .select({
        key: modelAccess.key,
        model: modelAccess.model,
        gistEffort: modelAccess.gistEffort,
        sortingEffort: modelAccess.sortingEffort,
      })
      .from(modelAccess)
      .where(eq(modelAccess.id, SINGLETON_ID))
      .get()
  }

  #store(access: CheckedModelAccess): void {
    const columns = { key: access.key, ...modelColumns(access) }
    this.#db
      .insert(modelAccess)
      .values({ id: SINGLETON_ID, ...columns })
      .onConflictDoUpdate({ target: modelAccess.id, set: columns })
      .run()
  }

  #changeModel(access: CheckedModelAccess): boolean {
    const stillHoldsKey = and(eq(modelAccess.id, SINGLETON_ID), eq(modelAccess.key, access.key))
    return this.#db.update(modelAccess).set(modelColumns(access)).where(stillHoldsKey).run().changes > 0
  }
}

function modelColumns({ model, efforts }: CheckedModelAccess) {
  return { model, gistEffort: efforts.gist, sortingEffort: efforts.sorting }
}
