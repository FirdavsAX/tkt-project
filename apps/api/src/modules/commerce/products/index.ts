import type {
  CreateProduct,
  Product,
  ProductErrorCode,
  UpdateProduct,
} from '@exam-prep/contracts/commerce-products'
import { eq, inArray, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { AppError } from '../../../core/errors'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'

const { modules, productModules, products } = schema

const missing = (code: ProductErrorCode, message: string) => new AppError(404, code, message)

/** Collects the joined modules of each group in course order. */
export const moduleIdList = sql<string[]>`coalesce(
  json_agg(${modules.id} order by ${modules.position}, ${modules.id})
    filter (where ${modules.id} is not null),
  '[]'
)`

const selectProducts = (db: Database) =>
  db
    .select({
      id: products.id,
      name: products.name,
      description: products.description,
      isActive: products.isActive,
      position: products.position,
      moduleIds: moduleIdList,
    })
    .from(products)
    .leftJoin(productModules, eq(productModules.productId, products.id))
    .leftJoin(modules, eq(modules.id, productModules.moduleId))
    .groupBy(products.id)

export async function listProducts(db: Database): Promise<Product[]> {
  return selectProducts(db).orderBy(products.position, products.createdAt, products.id)
}

async function getProduct(db: Database, id: string): Promise<Product> {
  const [product] = await selectProducts(db).where(eq(products.id, id))
  if (!product) throw missing('product_not_found', 'No such product')
  return product
}

async function addModules(tx: Database, productId: string, moduleIds: string[]) {
  const found = await tx.$count(modules, inArray(modules.id, moduleIds))
  if (found !== moduleIds.length) throw missing('module_not_found', 'No such module')
  await tx.insert(productModules).values(moduleIds.map((moduleId) => ({ productId, moduleId })))
}

export async function createProduct(
  tx: Database,
  actorId: string,
  { moduleIds, ...values }: CreateProduct,
): Promise<Product> {
  const [created] = await tx.insert(products).values(values).returning({ id: products.id })
  if (!created) throw new Error('The product was not saved')
  await addModules(tx, created.id, moduleIds)
  await writeAudit(tx, {
    actorId,
    action: 'product.created',
    entityType: 'product',
    entityId: created.id,
    reason: null,
    details: { ...values, moduleIds },
  })
  return getProduct(tx, created.id)
}

/** Changes what later grants open. Existing grants keep the modules they were given. */
export async function updateProduct(
  db: Database,
  actorId: string,
  id: string,
  change: UpdateProduct,
): Promise<Product> {
  const { moduleIds, ...values } = change
  return db.transaction(async (tx) => {
    // Always writes the row first: its lock makes two changes of one product wait for each other.
    const updated = await tx
      .update(products)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning({ id: products.id })
    if (updated.length === 0) throw missing('product_not_found', 'No such product')
    if (moduleIds) {
      await tx.delete(productModules).where(eq(productModules.productId, id))
      await addModules(tx, id, moduleIds)
    }
    await writeAudit(tx, {
      actorId,
      action: 'product.updated',
      entityType: 'product',
      entityId: id,
      reason: null,
      details: change,
    })
    return getProduct(tx, id)
  })
}
