import { model } from "@medusajs/framework/utils"
import ProductCategory from "./product-category"

const ReturnEligibilityRule = model
  .define("ReturnEligibilityRule", {
    id: model.id({ prefix: "rer" }).primaryKey(),
    product_category_id: model.text().nullable(),
    return_days: model.number().default(30),
    is_auto_returnable: model.boolean().default(true),
    priority: model.number().default(0),
    is_active: model.boolean().default(true),
    metadata: model.json().nullable(),
    product_category: model
      .belongsTo<() => typeof ProductCategory>(() => ProductCategory, {
        mappedBy: "return_eligibility_rules",
      })
      .nullable(),
  })
  .indexes([
    {
      name: "IDX_return_eligibility_rule_product_category_id",
      on: ["product_category_id"],
      unique: false,
      where: "deleted_at IS NULL AND is_active = 1",
    },
    {
      name: "IDX_return_eligibility_rule_priority",
      on: ["priority"],
      unique: false,
      where: "deleted_at IS NULL AND is_active = 1",
    },
  ])

export default ReturnEligibilityRule
