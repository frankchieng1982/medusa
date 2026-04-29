import { MathBN } from "@medusajs/framework/utils"
import {
  validateReturnEligibility,
  ReturnEligibilityRuleDTO,
  ProductDTO,
} from "../validate-return-eligibility"

describe("validateReturnEligibility", () => {
  const mockRemoteQuery = jest.fn()
  const mockContainer = {
    resolve: jest.fn((key) => {
      if (key === "remote_query") {
        return mockRemoteQuery
      }
      return null
    }),
  } as any

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe("默认规则测试", () => {
    it("没有配置任何规则时，应使用默认值：30天可退，可自动入库", async () => {
      mockRemoteQuery
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 10)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(true)
      expect(result.itemRules["item_1"].return_days).toBe(30)
      expect(result.itemRules["item_1"].is_auto_returnable).toBe(true)
    })

    it("存在默认规则时，应使用默认规则", async () => {
      const defaultRule: ReturnEligibilityRuleDTO = {
        id: "rer_default",
        product_category_id: null,
        return_days: 14,
        is_auto_returnable: false,
        priority: 0,
        is_active: true,
      }

      mockRemoteQuery
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([defaultRule])

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 10)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(true)
      expect(result.itemRules["item_1"].return_days).toBe(14)
      expect(result.itemRules["item_1"].is_auto_returnable).toBe(false)
    })
  })

  describe("多分类优先级测试", () => {
    it("商品属于多个分类时，应使用优先级最高的规则", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [
            { id: "cat_1", name: "Electronics" },
            { id: "cat_2", name: "High-End" },
          ],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 30,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
        {
          id: "rer_2",
          product_category_id: "cat_2",
          return_days: 7,
          is_auto_returnable: false,
          priority: 10,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 5)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(true)
      expect(result.itemRules["item_1"].return_days).toBe(7)
      expect(result.itemRules["item_1"].is_auto_returnable).toBe(false)
      expect(result.itemRules["item_1"].category_name).toBe("High-End")
    })

    it("同一分类有多个规则时，应使用优先级最高的规则", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [{ id: "cat_1", name: "Electronics" }],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 30,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
        {
          id: "rer_2",
          product_category_id: "cat_1",
          return_days: 14,
          is_auto_returnable: false,
          priority: 10,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 5)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(true)
      expect(result.itemRules["item_1"].return_days).toBe(14)
      expect(result.itemRules["item_1"].is_auto_returnable).toBe(false)
    })
  })

  describe("超过可退天数测试", () => {
    it("订单超过可退天数时，应返回 ORDER_EXPIRED 错误", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [{ id: "cat_1", name: "Electronics" }],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 14,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 20)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(false)
      expect(result.errors.length).toBe(1)
      expect(result.errors[0].errorType).toBe("ORDER_EXPIRED")
      expect(result.errors[0].message).toContain("已超过可退期限")
      expect(result.errors[0].details?.returnDays).toBe(14)
      expect(result.errors[0].details?.daysSinceOrder).toBe(20)
    })

    it("多个商品超过可退天数时，应返回所有错误", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [
            { id: "cat_1", name: "Electronics" },
          ],
        },
        {
          id: "prod_2",
          categories: [
            { id: "cat_2", name: "Clothing" },
          ],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 14,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
        {
          id: "rer_2",
          product_category_id: "cat_2",
          return_days: 30,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 20)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
            {
              id: "item_2",
              quantity: 1,
              product_id: "prod_2",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(false)
      expect(result.errors.length).toBe(1)
      expect(result.errors[0].itemId).toBe("item_1")
      expect(result.errors[0].errorType).toBe("ORDER_EXPIRED")
    })
  })

  describe("部分退货超过剩余数量测试", () => {
    it("退货数量超过剩余可退数量时，应返回 QUANTITY_EXCEEDED 错误", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [{ id: "cat_1", name: "Electronics" }],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 30,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 5)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 5,
              product_id: "prod_1",
              fulfilled_quantity: 10,
              return_requested_quantity: 3,
              return_received_quantity: 4,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(false)
      expect(result.errors.length).toBe(1)
      expect(result.errors[0].errorType).toBe("QUANTITY_EXCEEDED")
      expect(result.errors[0].message).toContain("退货数量超过剩余可退数量")
      expect(result.errors[0].details?.fulfilledQuantity).toBe(10)
      expect(result.errors[0].details?.alreadyReturnedQuantity).toBe(7)
      expect(result.errors[0].details?.availableQuantity).toBe(3)
      expect(result.errors[0].details?.requestedQuantity).toBe(5)
    })

    it("退货数量等于剩余可退数量时，应通过验证", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [{ id: "cat_1", name: "Electronics" }],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 30,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 5)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 3,
              product_id: "prod_1",
              fulfilled_quantity: 10,
              return_requested_quantity: 3,
              return_received_quantity: 4,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(true)
      expect(result.errors.length).toBe(0)
    })

    it("退货数量小于剩余可退数量时，应通过验证", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [{ id: "cat_1", name: "Electronics" }],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 30,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 5)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 2,
              product_id: "prod_1",
              fulfilled_quantity: 10,
              return_requested_quantity: 3,
              return_received_quantity: 4,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(true)
      expect(result.errors.length).toBe(0)
    })
  })

  describe("is_auto_returnable 语义测试", () => {
    it("is_auto_returnable = false 时，仍可退货，只是不会自动入库", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [{ id: "cat_1", name: "High-End" }],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 7,
          is_auto_returnable: false,
          priority: 1,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 5)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(true)
      expect(result.errors.length).toBe(0)
      expect(result.itemRules["item_1"].is_auto_returnable).toBe(false)
      expect(result.itemRules["item_1"].return_days).toBe(7)
    })

    it("部分商品 is_auto_returnable = false，部分 = true 时，都可退货", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [{ id: "cat_1", name: "High-End" }],
        },
        {
          id: "prod_2",
          categories: [{ id: "cat_2", name: "Regular" }],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 7,
          is_auto_returnable: false,
          priority: 1,
          is_active: true,
        },
        {
          id: "rer_2",
          product_category_id: "cat_2",
          return_days: 30,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 5)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
            {
              id: "item_2",
              quantity: 1,
              product_id: "prod_2",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(true)
      expect(result.errors.length).toBe(0)
      expect(result.itemRules["item_1"].is_auto_returnable).toBe(false)
      expect(result.itemRules["item_2"].is_auto_returnable).toBe(true)
    })
  })

  describe("综合场景测试", () => {
    it("多个商品有不同问题时，应返回所有错误", async () => {
      const products: ProductDTO[] = [
        {
          id: "prod_1",
          categories: [{ id: "cat_1", name: "Electronics" }],
        },
        {
          id: "prod_2",
          categories: [{ id: "cat_2", name: "Clothing" }],
        },
      ]

      const rules: ReturnEligibilityRuleDTO[] = [
        {
          id: "rer_1",
          product_category_id: "cat_1",
          return_days: 14,
          is_auto_returnable: true,
          priority: 1,
          is_active: true,
        },
        {
          id: "rer_2",
          product_category_id: "cat_2",
          return_days: 30,
          is_auto_returnable: false,
          priority: 1,
          is_active: true,
        },
      ]

      mockRemoteQuery
        .mockResolvedValueOnce(products)
        .mockResolvedValueOnce(rules)

      const orderCreatedAt = new Date()
      orderCreatedAt.setDate(orderCreatedAt.getDate() - 20)

      const result = await validateReturnEligibility(
        {
          orderId: "order_123",
          orderCreatedAt,
          items: [
            {
              id: "item_1",
              quantity: 1,
              product_id: "prod_1",
              fulfilled_quantity: 10,
              return_requested_quantity: 5,
              return_received_quantity: 5,
            },
            {
              id: "item_2",
              quantity: 10,
              product_id: "prod_2",
              fulfilled_quantity: 5,
              return_requested_quantity: 0,
              return_received_quantity: 0,
            },
          ],
        },
        { container: mockContainer }
      )

      expect(result.isValid).toBe(false)
      expect(result.errors.length).toBe(2)

      const item1Error = result.errors.find((e) => e.itemId === "item_1")
      const item2Error = result.errors.find((e) => e.itemId === "item_2")

      expect(item1Error?.errorType).toBe("ORDER_EXPIRED")
      expect(item2Error?.errorType).toBe("QUANTITY_EXCEEDED")

      expect(result.itemRules["item_1"].is_auto_returnable).toBe(true)
      expect(result.itemRules["item_2"].is_auto_returnable).toBe(false)
    })
  })
})
