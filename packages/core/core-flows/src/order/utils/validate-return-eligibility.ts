import {
  ContainerRegistrationKeys,
  MedusaError,
  MathBN,
  remoteQueryObjectFromString,
} from "@medusajs/framework/utils"

export type ReturnEligibilityValidationItem = {
  id: string
  quantity: number
  product_id?: string
  fulfilled_quantity?: number
  return_requested_quantity?: number
  return_received_quantity?: number
}

export type ReturnEligibilityValidationInput = {
  orderId: string
  orderCreatedAt: Date
  items: ReturnEligibilityValidationItem[]
}

export type ReturnEligibilityRuleDTO = {
  id: string
  product_category_id: string | null
  return_days: number
  is_auto_returnable: boolean
  priority: number
  is_active: boolean
}

export type ProductDTO = {
  id: string
  categories: {
    id: string
    name: string
  }[]
}

export type ReturnEligibilityValidationResult = {
  isValid: boolean
  errors: ReturnEligibilityError[]
  itemRules: Record<string, ReturnEligibilityRuleItem>
}

export type ReturnEligibilityRuleItem = {
  return_days: number
  is_auto_returnable: boolean
  category_name?: string
}

export type ReturnEligibilityError = {
  itemId: string
  errorType: "ORDER_EXPIRED" | "QUANTITY_EXCEEDED"
  message: string
  details?: {
    orderCreatedAt?: string
    returnDays?: number
    daysSinceOrder?: number
    requestedQuantity?: number
    availableQuantity?: number
    fulfilledQuantity?: number
    alreadyReturnedQuantity?: number
  }
}

const DEFAULT_RETURN_DAYS = 30
const DEFAULT_AUTO_RETURNABLE = true

export async function validateReturnEligibility(
  {
    orderId,
    orderCreatedAt,
    items,
  }: ReturnEligibilityValidationInput,
  { container }
): Promise<ReturnEligibilityValidationResult> {
  const remoteQuery = container.resolve(ContainerRegistrationKeys.REMOTE_QUERY)

  const errors: ReturnEligibilityError[] = []
  const itemRules: Record<string, ReturnEligibilityRuleItem> = {}
  const now = new Date()

  const productIds = items
    .map((item) => item.product_id)
    .filter(Boolean) as string[]

  let productsWithCategories: ProductDTO[] = []
  let eligibilityRules: ReturnEligibilityRuleDTO[] = []

  if (productIds.length > 0) {
    const productsQuery = remoteQueryObjectFromString({
      entry_point: "products",
      fields: ["id", "categories.id", "categories.name"],
      variables: { id: productIds, limit: null },
    })
    productsWithCategories = await remoteQuery(productsQuery)

    const rulesQuery = remoteQueryObjectFromString({
      entry_point: "return_eligibility_rules",
      fields: [
        "id",
        "product_category_id",
        "return_days",
        "is_auto_returnable",
        "priority",
        "is_active",
      ],
      variables: {
        filters: {
          is_active: true,
        },
        limit: null,
      },
    })
    eligibilityRules = await remoteQuery(rulesQuery)
  }

  const defaultRule = eligibilityRules.find((r) => r.product_category_id === null)

  for (const item of items) {
    const product = productsWithCategories.find((p) => p.id === item.product_id)
    const categories = product?.categories || []

    const applicableRules: ReturnEligibilityRuleDTO[] = []

    for (const category of categories) {
      const categoryRules = eligibilityRules.filter(
        (r) => r.product_category_id === category.id
      )
      applicableRules.push(...categoryRules)
    }

    applicableRules.sort((a, b) => b.priority - a.priority)

    const applicableRule = applicableRules[0] || defaultRule

    const returnDays = applicableRule?.return_days ?? DEFAULT_RETURN_DAYS
    const isAutoReturnable =
      applicableRule?.is_auto_returnable ?? DEFAULT_AUTO_RETURNABLE

    const matchingCategory = categories.find(
      (c) => c.id === applicableRule?.product_category_id
    )

    itemRules[item.id] = {
      return_days: returnDays,
      is_auto_returnable: isAutoReturnable,
      category_name: matchingCategory?.name,
    }

    const orderDate = new Date(orderCreatedAt)
    const daysSinceOrder = Math.floor(
      (now.getTime() - orderDate.getTime()) / (1000 * 60 * 60 * 24)
    )

    if (daysSinceOrder > returnDays) {
      errors.push({
        itemId: item.id,
        errorType: "ORDER_EXPIRED",
        message: `商品 ${item.id} 已超过可退期限。订单创建于 ${orderCreatedAt.toISOString().split("T")[0]}，可退天数为 ${returnDays} 天，已过去 ${daysSinceOrder} 天`,
        details: {
          orderCreatedAt: orderCreatedAt.toISOString(),
          returnDays: returnDays,
          daysSinceOrder: daysSinceOrder,
        },
      })
    }

    const fulfilledQuantity = item.fulfilled_quantity ?? 0
    const alreadyReturned = MathBN.add(
      item.return_requested_quantity ?? 0,
      item.return_received_quantity ?? 0
    )
    const availableToReturn = MathBN.sub(fulfilledQuantity, alreadyReturned)

    if (MathBN.gt(item.quantity, availableToReturn)) {
      errors.push({
        itemId: item.id,
        errorType: "QUANTITY_EXCEEDED",
        message: `商品 ${item.id} 退货数量超过剩余可退数量。已发货 ${fulfilledQuantity}，已退 ${alreadyReturned}，剩余可退 ${availableToReturn}，请求退货 ${item.quantity}`,
        details: {
          requestedQuantity: item.quantity,
          availableQuantity: availableToReturn as number,
          fulfilledQuantity: fulfilledQuantity as number,
          alreadyReturnedQuantity: alreadyReturned as number,
        },
      })
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    itemRules,
  }
}

export function throwIfReturnNotEligible(
  validationResult: ReturnEligibilityValidationResult
) {
  if (!validationResult.isValid) {
    const errorMessages = validationResult.errors.map((e) => e.message).join("; ")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `退货资格验证失败: ${errorMessages}`
    )
  }
}

export async function getReturnEligibilityRulesForItems(
  {
    items,
  orderId,
  orderCreatedAt,
  returnItemIds,
  returnItemQuantities,
  returnItemVariantIds,
  returnItemProductIds,
  locationId,
  inventoryAdjustmentItems,
  variantInventoryItems,
}: {
  items: { id: string; product_id?: string; variant_id?: string }[]
  orderId: string
  orderCreatedAt: Date
  returnItemIds: string[]
  returnItemQuantities: Record<string, number>
  returnItemVariantIds: Record<string, string>
  returnItemProductIds: Record<string, string>
  locationId: string
  inventoryAdjustmentItems: {
    inventory_item_id: string
    location_id: string
    adjustment: number
    variant_id: string
  }[]
  variantInventoryItems: Map<
    string,
    {
      variant_id: string
      inventory_item_id: string
      required_quantity: number
    }
  >
},
  { container }
): Promise<{
  autoRestockItems: {
    inventory_item_id: string
    location_id: string
    adjustment: number
  }[]
  manualRestockItems: {
    itemId: string
    variantId: string
    productId: string
    quantity: number
    categoryName?: string
  }[]
}> {
  const remoteQuery = container.resolve(ContainerRegistrationKeys.REMOTE_QUERY)

  const productIds = items
    .map((item) => item.product_id)
    .filter(Boolean) as string[]

  let productsWithCategories: ProductDTO[] = []
  let eligibilityRules: ReturnEligibilityRuleDTO[] = []

  if (productIds.length > 0) {
    const productsQuery = remoteQueryObjectFromString({
      entry_point: "products",
      fields: ["id", "categories.id", "categories.name"],
      variables: { id: productIds, limit: null },
    })
    productsWithCategories = await remoteQuery(productsQuery)

    const rulesQuery = remoteQueryObjectFromString({
      entry_point: "return_eligibility_rules",
      fields: [
        "id",
        "product_category_id",
        "return_days",
        "is_auto_returnable",
        "priority",
        "is_active",
      ],
      variables: {
        filters: {
          is_active: true,
        },
        limit: null,
      },
    })
    eligibilityRules = await remoteQuery(rulesQuery)
  }

  const defaultRule = eligibilityRules.find((r) => r.product_category_id === null)
  const defaultAutoReturnable = defaultRule?.is_auto_returnable ?? DEFAULT_AUTO_RETURNABLE

  const variantIdToItemId: Record<string, string> = {}
  for (const itemId of returnItemIds) {
    const variantId = returnItemVariantIds[itemId]
    if (variantId) {
      variantIdToItemId[variantId] = itemId
    }
  }

  const autoRestockItems: {
    inventory_item_id: string
    location_id: string
    adjustment: number
  }[] = []

  const manualRestockItems: {
    itemId: string
    variantId: string
    productId: string
    quantity: number
    categoryName?: string
  }[] = []

  const processedVariants = new Set<string>()

  for (const invItem of inventoryAdjustmentItems) {
    const variantId = invItem.variant_id

    if (processedVariants.has(variantId)) {
      continue
    }
    processedVariants.add(variantId)

    const itemId = variantIdToItemId[variantId]
    const productId = itemId ? returnItemProductIds[itemId] : undefined

    const product = productsWithCategories.find((p) => p.id === productId)
    const categories = product?.categories || []

    const applicableRules: ReturnEligibilityRuleDTO[] = []
    for (const category of categories) {
      const categoryRules = eligibilityRules.filter(
        (r) => r.product_category_id === category.id
      )
      applicableRules.push(...categoryRules)
    }
    applicableRules.sort((a, b) => b.priority - a.priority)

    const applicableRule = applicableRules[0] || defaultRule
    const isAutoReturnable = applicableRule?.is_auto_returnable ?? defaultAutoReturnable

    const matchingCategory = categories.find(
      (c) => c.id === applicableRule?.product_category_id
    )

    const inventoryItemsForVariant = inventoryAdjustmentItems.filter(
      (i) => i.variant_id === variantId
    )

    if (isAutoReturnable) {
      for (const invItemForVariant of inventoryItemsForVariant) {
        autoRestockItems.push({
          inventory_item_id: invItemForVariant.inventory_item_id,
          location_id: invItemForVariant.location_id,
          adjustment: invItemForVariant.adjustment,
        })
      }
    } else {
      const quantity = returnItemQuantities[itemId!] ?? 0
      manualRestockItems.push({
        itemId: itemId!,
        variantId: variantId,
        productId: productId ?? "",
        quantity: quantity,
        categoryName: matchingCategory?.name,
      })
    }
  }

  return {
    autoRestockItems,
    manualRestockItems,
  }
}
