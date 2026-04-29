export enum Entities {
  returnEligibilityRule = "return_eligibility_rule",
}

export const defaultAdminReturnEligibilityRuleFields = [
  "id",
  "product_category_id",
  "return_days",
  "is_auto_returnable",
  "priority",
  "is_active",
  "metadata",
  "created_at",
  "updated_at",
]

export const defaultAdminDetailsReturnEligibilityRuleFields = [
  ...defaultAdminReturnEligibilityRuleFields,
  "product_category.*",
]

export const retrieveTransformQueryConfig = {
  defaults: defaultAdminDetailsReturnEligibilityRuleFields,
  isList: false,
  entity: Entities.returnEligibilityRule,
}

export const listTransformQueryConfig = {
  defaults: defaultAdminReturnEligibilityRuleFields,
  defaultLimit: 20,
  isList: true,
  entity: Entities.returnEligibilityRule,
}
