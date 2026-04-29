import {
  ContainerRegistrationKeys,
  MedusaError,
  remoteQueryObjectFromString,
} from "@medusajs/framework/utils"

export type ReturnEligibilityValidationItem = {
  id: string
  quantity: number
  product_id?: string
}

export type ReturnEligibilityValidationInput = {
  orderId: string
  orderCreatedAt: Date
  items: ReturnEligibilityValidationItem[]
  existingReturnedQuantities?: Record<string, number>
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
}

export type ReturnEligibilityError = {
  itemId: string
  errorType: "ORDER_EXPIRED" | "CATEGORY_NOT_RETURNABLE" | "QUANTITY_EXCEEDED"
  message: string
  details?: {
    orderCreatedAt?: string
    returnDays?: number
    categoryName?: string
    requestedQuantity?: number
    availableQuantity?: number
  }
}

const DEFAULT_RETURN_DAYS = 30
const DEFAULT_AUTO_RETURNABLE = true

export async function validateReturnEligibility(
  {
    orderId,
    orderCreatedAt,
    items,
    existingReturnedQuantities = {},
  }: ReturnEligibilityValidationInput,
  { container }
): Promise<ReturnEligibilityValidationResult> {
  const remoteQuery = container.resolve(ContainerRegistrationKeys.REMOTE_QUERY)

  const errors: ReturnEligibilityError[] = []
  const now = new Date()

  const productIds = items
    .map((item) => item.product_id)
    .filter(Boolean) as string[]

  let productsWithCategories: ProductDTO[] = []
  let eligibilityRules: ReturnEligibilityRuleDTO[] = []

  if (productIds.length > 0) {
    const productsQuery = remoteQueryObjectFromString({
      entryPoint: "products",
      fields: ["id", "categories.id", "categories.name"],
      variables: { id: productIds, limit: null },
    })
    productsWithCategories = await remoteQuery(productsQuery)

    const rulesQuery = remoteQueryObjectFromString({
      entryPoint: "return_eligibility_rules",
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

    if (!isAutoReturnable) {
      const categoryNames = categories.map((c) => c.name).join(", ")
      errors.push({
        itemId: item.id,
        errorType: "CATEGORY_NOT_RETURNABLE",
        message: `商品 ${item.id} 所属分类 ${categoryNames || "未分类"} 不支持退货`,
        details: {
          categoryName: categoryNames || "未分类",
        },
      })
    }

    const orderDate = new Date(orderCreatedAt)
    const daysSinceOrder = Math.floor(
      (now.getTime() - orderDate.getTime()) / (1000 * 60 * 60 * 24)
    )

    if (daysSinceOrder > returnDays) {
      errors.push({
        itemId: item.id,
        errorType: "ORDER_EXPIRED",
        message: `订单已超过可退期限。订单创建于 ${orderCreatedAt.toISOString().split("T")[0]}，可退天数为 ${returnDays} 天，已过去 ${daysSinceOrder} 天`,
        details: {
          orderCreatedAt: orderCreatedAt.toISOString(),
          returnDays: returnDays,
        },
      })
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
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
