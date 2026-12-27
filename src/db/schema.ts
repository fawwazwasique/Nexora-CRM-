import {
  pgTable,
  serial,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// 1. Core Organization, RBAC & Security

export const organizations = pgTable('organizations', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  industry: text('industry').notNull().default('automotive_parts'),
  baseCurrency: text('base_currency').notNull().default('AED'),
  costingMethod: text('costing_method').notNull().default('FIFO'),
  taxRatePct: numeric('tax_rate_pct', { precision: 6, scale: 2 }).notNull().default('5.00'),
  allowNegativeStock: boolean('allow_negative_stock').notNull().default(false),
  configJson: jsonb('config_json').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const branches = pgTable('branches', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  country: text('country').notNull().default('UAE'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('branches_org_code_idx').on(t.organizationId, t.code),
]);

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  permissionsJson: jsonb('permissions_json').$type<string[]>().notNull().default([]),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  organizationId: integer('organization_id').references(() => organizations.id),
  branchId: integer('branch_id').references(() => branches.id),
  roleId: integer('role_id').references(() => roles.id),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id),
  userId: integer('user_id').references(() => users.id),
  userEmail: text('user_email').notNull().default('system'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  detailsJson: jsonb('details_json').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('audit_entity_idx').on(t.entityType, t.entityId),
  index('audit_created_idx').on(t.createdAt),
]);

export const approvalRequests = pgTable('approval_requests', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  requestType: text('request_type').notNull(), // STOCK_ADJUSTMENT, PURCHASE_ORDER, DISCOUNT, REVERSAL
  entityType: text('entity_type').notNull(),
  entityId: integer('entity_id').notNull(),
  referenceNumber: text('reference_number').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  amountValue: numeric('amount_value', { precision: 14, scale: 2 }).default('0'),
  status: text('status').notNull().default('PENDING'), // PENDING, APPROVED, REJECTED
  requestedBy: integer('requested_by').references(() => users.id),
  reviewedBy: integer('reviewed_by').references(() => users.id),
  reviewNote: text('review_note'),
  requestedAt: timestamp('requested_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
}, (t) => [
  index('approval_status_idx').on(t.status),
]);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  userId: integer('user_id').references(() => users.id),
  severity: text('severity').notNull().default('INFO'), // INFO, WARNING, CRITICAL
  category: text('category').notNull(), // INVENTORY, PROCUREMENT, SALES, LOGISTICS, APPROVAL
  title: text('title').notNull(),
  message: text('message').notNull(),
  entityType: text('entity_type'),
  entityId: text('entity_id'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Master Data

export const productCategories = pgTable('product_categories', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description'),
}, (t) => [
  uniqueIndex('cat_org_code_idx').on(t.organizationId, t.code),
]);

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  country: text('country').notNull().default('UAE'),
  contactName: text('contact_name'),
  email: text('email'),
  phone: text('phone'),
  paymentTermsDays: integer('payment_terms_days').notNull().default(30),
  leadTimeDays: integer('lead_time_days').notNull().default(14),
  onTimeDeliveryPct: numeric('on_time_delivery_pct', { precision: 5, scale: 2 }).notNull().default('95.00'),
  qualityPct: numeric('quality_pct', { precision: 5, scale: 2 }).notNull().default('98.00'),
  status: text('status').notNull().default('ACTIVE'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('suppliers_org_code_idx').on(t.organizationId, t.code),
]);

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  branchId: integer('branch_id').references(() => branches.id),
  code: text('code').notNull(),
  name: text('name').notNull(),
  segment: text('segment').notNull().default('Workshop'), // Dealer, Workshop, Fleet, Wholesale, Retail
  contactName: text('contact_name'),
  email: text('email'),
  phone: text('phone'),
  city: text('city').default('Dubai'),
  taxId: text('tax_id'),
  creditLimit: numeric('credit_limit', { precision: 14, scale: 2 }).notNull().default('50000.00'),
  paymentTermsDays: integer('payment_terms_days').notNull().default(30),
  status: text('status').notNull().default('ACTIVE'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('customers_org_code_idx').on(t.organizationId, t.code),
]);

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  skuCode: text('sku_code').notNull(),
  partNumber: text('part_number').notNull(),
  oemPartNumber: text('oem_part_number'),
  name: text('name').notNull(),
  description: text('description'),
  brand: text('brand').notNull(),
  categoryId: integer('category_id').references(() => productCategories.id),
  subcategory: text('subcategory'),
  productType: text('product_type').notNull().default('STOCKED'), // STOCKED, CONSUMABLE, KIT
  uom: text('uom').notNull().default('PCS'),
  barcode: text('barcode'),
  manufacturer: text('manufacturer'),
  vehicleMake: text('vehicle_make'),
  vehicleModel: text('vehicle_model'),
  modelYear: text('model_year'),
  engineCompatibility: text('engine_compatibility'),
  alternativeSku: text('alternative_sku'),
  substituteSkus: jsonb('substitute_skus').$type<string[]>().default([]),
  purchasePrice: numeric('purchase_price', { precision: 14, scale: 4 }).notNull().default('0'),
  landedCost: numeric('landed_cost', { precision: 14, scale: 4 }).notNull().default('0'),
  standardCost: numeric('standard_cost', { precision: 14, scale: 4 }).notNull().default('0'),
  sellingPrice: numeric('selling_price', { precision: 14, scale: 4 }).notNull().default('0'),
  minSellingPrice: numeric('min_selling_price', { precision: 14, scale: 4 }).notNull().default('0'),
  taxClass: text('tax_class').notNull().default('VAT_5'),
  reorderLevel: numeric('reorder_level', { precision: 14, scale: 4 }).notNull().default('10'),
  safetyStock: numeric('safety_stock', { precision: 14, scale: 4 }).notNull().default('5'),
  maxStock: numeric('max_stock', { precision: 14, scale: 4 }).notNull().default('200'),
  moq: numeric('moq', { precision: 14, scale: 4 }).notNull().default('10'),
  leadTimeDays: integer('lead_time_days').notNull().default(14),
  avgDailyDemand: numeric('avg_daily_demand', { precision: 14, scale: 4 }).notNull().default('0'),
  demandCv: numeric('demand_cv', { precision: 8, scale: 4 }).notNull().default('0'),
  abcClass: text('abc_class').notNull().default('C'), // A, B, C
  xyzClass: text('xyz_class').notNull().default('Z'), // X, Y, Z
  fsnClass: text('fsn_class').notNull().default('N'), // F, S, N
  status: text('status').notNull().default('ACTIVE'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('products_org_sku_idx').on(t.organizationId, t.skuCode),
  index('products_category_idx').on(t.categoryId),
  index('products_brand_idx').on(t.brand),
]);

export const productSuppliers = pgTable('product_suppliers', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id).notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id).notNull(),
  supplierSku: text('supplier_sku'),
  unitCost: numeric('unit_cost', { precision: 14, scale: 4 }).notNull().default('0'),
  leadTimeDays: integer('lead_time_days').notNull().default(14),
  moq: numeric('moq', { precision: 14, scale: 4 }).notNull().default('1'),
  isPreferred: boolean('is_preferred').notNull().default(false),
}, (t) => [
  uniqueIndex('prod_sup_unique_idx').on(t.productId, t.supplierId),
]);

export const warehouses = pgTable('warehouses', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  branchId: integer('branch_id').references(() => branches.id).notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  address: text('address'),
  capacityUnits: integer('capacity_units').notNull().default(50000),
  costingMethod: text('costing_method').notNull().default('FIFO'),
  allowNegativeStock: boolean('allow_negative_stock').notNull().default(false),
  status: text('status').notNull().default('ACTIVE'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('warehouses_org_code_idx').on(t.organizationId, t.code),
]);

export const warehouseLocations = pgTable('warehouse_locations', {
  id: serial('id').primaryKey(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  zone: text('zone').notNull(),
  rack: text('rack').notNull(),
  shelf: text('shelf').notNull(),
  binCode: text('bin_code').notNull(),
  locationType: text('location_type').notNull().default('STORAGE'), // RECEIVING, STORAGE, PICKING, QUARANTINE, DAMAGED
  isActive: boolean('is_active').notNull().default(true),
}, (t) => [
  uniqueIndex('wh_loc_bin_idx').on(t.warehouseId, t.binCode),
]);

// 3. Transactional Inventory Engine (Immutable Ledger + FIFO Cost Layers)

export const inventoryTransactions = pgTable('inventory_transactions', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  transactionNumber: text('transaction_number').notNull().unique(),
  idempotencyKey: text('idempotency_key').unique(),
  transactionDate: timestamp('transaction_date').defaultNow().notNull(),
  movementType: text('movement_type').notNull(),
  // OPENING_STOCK, PURCHASE_RECEIPT, GRN, CUSTOMER_RETURN, TRANSFER_IN, ADJUSTMENT_IN,
  // SALES_DISPATCH, SUPPLIER_RETURN, TRANSFER_OUT, DAMAGE_WRITEOFF, ADJUSTMENT_OUT,
  // RESERVATION, RESERVATION_RELEASE, ALLOCATION, DEALLOCATION, QUARANTINE, QUALITY_RELEASE, REVERSAL
  direction: text('direction').notNull(), // IN, OUT, NEUTRAL
  productId: integer('product_id').references(() => products.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  locationId: integer('location_id').references(() => warehouseLocations.id),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 4 }).notNull().default('0'),
  totalValuation: numeric('total_valuation', { precision: 14, scale: 4 }).notNull().default('0'),
  sourceDocType: text('source_doc_type').notNull(), // OPENING, PO, GRN, SO, TRANSFER, COUNT, MANUAL, RETURN
  sourceDocId: text('source_doc_id'),
  referenceNumber: text('reference_number').notNull(),
  relatedTransactionId: integer('related_transaction_id'),
  isReversal: boolean('is_reversal').notNull().default(false),
  reversedTransactionId: integer('reversed_transaction_id'),
  approvalStatus: text('approval_status').notNull().default('APPROVED'),
  status: text('status').notNull().default('POSTED'), // POSTED, REVERSED
  userId: integer('user_id').references(() => users.id),
  notes: text('notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('inv_tx_prod_wh_idx').on(t.productId, t.warehouseId, t.transactionDate),
  index('inv_tx_type_idx').on(t.movementType),
  index('inv_tx_ref_idx').on(t.referenceNumber),
  index('inv_tx_source_idx').on(t.sourceDocType, t.sourceDocId),
]);

export const inventoryCostLayers = pgTable('inventory_cost_layers', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  sourceTransactionId: integer('source_transaction_id').references(() => inventoryTransactions.id).notNull(),
  receiptDate: timestamp('receipt_date').notNull(),
  originalQty: numeric('original_qty', { precision: 14, scale: 4 }).notNull(),
  remainingQty: numeric('remaining_qty', { precision: 14, scale: 4 }).notNull(),
  unitPurchaseCost: numeric('unit_purchase_cost', { precision: 14, scale: 4 }).notNull(),
  freightCostPerUnit: numeric('freight_cost_per_unit', { precision: 14, scale: 4 }).notNull().default('0'),
  customsCostPerUnit: numeric('customs_cost_per_unit', { precision: 14, scale: 4 }).notNull().default('0'),
  insuranceCostPerUnit: numeric('insurance_cost_per_unit', { precision: 14, scale: 4 }).notNull().default('0'),
  otherCostPerUnit: numeric('other_cost_per_unit', { precision: 14, scale: 4 }).notNull().default('0'),
  landedUnitCost: numeric('landed_unit_cost', { precision: 14, scale: 4 }).notNull(),
  isEstimatedLandedCost: boolean('is_estimated_landed_cost').notNull().default(false),
  status: text('status').notNull().default('OPEN'), // OPEN, EXHAUSTED, REVERSED
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('fifo_layer_prod_wh_idx').on(t.productId, t.warehouseId, t.status, t.receiptDate),
]);

export const fifoConsumptions = pgTable('fifo_consumptions', {
  id: serial('id').primaryKey(),
  outwardTransactionId: integer('outward_transaction_id').references(() => inventoryTransactions.id).notNull(),
  costLayerId: integer('cost_layer_id').references(() => inventoryCostLayers.id).notNull(),
  quantityConsumed: numeric('quantity_consumed', { precision: 14, scale: 4 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 4 }).notNull(),
  totalCost: numeric('total_cost', { precision: 14, scale: 4 }).notNull(),
  isReversed: boolean('is_reversed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('fifo_cons_tx_idx').on(t.outwardTransactionId),
  index('fifo_cons_layer_idx').on(t.costLayerId),
]);

export const inventoryReservations = pgTable('inventory_reservations', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  reservationNumber: text('reservation_number').notNull().unique(),
  productId: integer('product_id').references(() => products.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  sourceDocType: text('source_doc_type').notNull(), // SALES_ORDER, MANUAL
  sourceDocId: text('source_doc_id').notNull(),
  referenceNumber: text('reference_number').notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  fulfilledQty: numeric('fulfilled_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE, FULFILLED, RELEASED
  userId: integer('user_id').references(() => users.id),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('inv_res_prod_wh_idx').on(t.productId, t.warehouseId, t.status),
  index('inv_res_source_idx').on(t.sourceDocType, t.sourceDocId),
]);

export const stockBalances = pgTable('stock_balances', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  openingQty: numeric('opening_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  inwardQty: numeric('inward_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  outwardQty: numeric('outward_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  availableQty: numeric('available_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  reservedQty: numeric('reserved_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  allocatedQty: numeric('allocated_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  inTransitQty: numeric('in_transit_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  damagedQty: numeric('damaged_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  quarantinedQty: numeric('quarantined_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  returnedQty: numeric('returned_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  closingQty: numeric('closing_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  totalValuation: numeric('total_valuation', { precision: 14, scale: 4 }).notNull().default('0'),
  lastMovementDate: timestamp('last_movement_date'),
  lastSalesDate: timestamp('last_sales_date'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('stock_bal_prod_wh_idx').on(t.productId, t.warehouseId),
]);

export const stockTransfers = pgTable('stock_transfers', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  transferNumber: text('transfer_number').notNull().unique(),
  sourceWarehouseId: integer('source_warehouse_id').references(() => warehouses.id).notNull(),
  destWarehouseId: integer('dest_warehouse_id').references(() => warehouses.id).notNull(),
  status: text('status').notNull().default('COMPLETED'), // DRAFT, IN_TRANSIT, COMPLETED, REVERSED
  notes: text('notes'),
  userId: integer('user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stockTransferLines = pgTable('stock_transfer_lines', {
  id: serial('id').primaryKey(),
  transferId: integer('transfer_id').references(() => stockTransfers.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 4 }).notNull().default('0'),
  outwardTxId: integer('outward_tx_id').references(() => inventoryTransactions.id),
  inwardTxId: integer('inward_tx_id').references(() => inventoryTransactions.id),
});

export const stockCounts = pgTable('stock_counts', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  countNumber: text('count_number').notNull().unique(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  countType: text('count_type').notNull().default('CYCLE'), // CYCLE, FULL_PHYSICAL
  isBlind: boolean('is_blind').notNull().default(false),
  status: text('status').notNull().default('IN_PROGRESS'), // IN_PROGRESS, PENDING_APPROVAL, APPROVED, REJECTED, POSTED
  notes: text('notes'),
  createdBy: integer('created_by').references(() => users.id),
  approvedBy: integer('approved_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  postedAt: timestamp('posted_at'),
});

export const stockCountLines = pgTable('stock_count_lines', {
  id: serial('id').primaryKey(),
  countId: integer('count_id').references(() => stockCounts.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  systemQty: numeric('system_qty', { precision: 14, scale: 4 }).notNull(),
  countedQty: numeric('counted_qty', { precision: 14, scale: 4 }),
  varianceQty: numeric('variance_qty', { precision: 14, scale: 4 }).default('0'),
  unitCost: numeric('unit_cost', { precision: 14, scale: 4 }).notNull().default('0'),
  varianceValue: numeric('variance_value', { precision: 14, scale: 4 }).default('0'),
  adjustmentTxId: integer('adjustment_tx_id').references(() => inventoryTransactions.id),
});

// 4. CRM & Sales

export const crmLeads = pgTable('crm_leads', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  leadNumber: text('lead_number').notNull().unique(),
  companyName: text('company_name').notNull(),
  contactName: text('contact_name').notNull(),
  email: text('email'),
  phone: text('phone'),
  stage: text('stage').notNull().default('NEW'), // NEW, QUALIFIED, ENQUIRY, QUOTED, WON, LOST
  expectedValue: numeric('expected_value', { precision: 14, scale: 2 }).notNull().default('0'),
  source: text('source').default('Direct'),
  customerId: integer('customer_id').references(() => customers.id),
  notes: text('notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const quotations = pgTable('quotations', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  quoteNumber: text('quote_number').notNull().unique(),
  customerId: integer('customer_id').references(() => customers.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  quoteDate: timestamp('quote_date').defaultNow().notNull(),
  validUntil: timestamp('valid_until'),
  subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull().default('0'),
  discountPct: numeric('discount_pct', { precision: 6, scale: 2 }).notNull().default('0'),
  taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  status: text('status').notNull().default('DRAFT'), // DRAFT, PENDING_APPROVAL, APPROVED, CONVERTED, REJECTED
  notes: text('notes'),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const quotationLines = pgTable('quotation_lines', {
  id: serial('id').primaryKey(),
  quotationId: integer('quotation_id').references(() => quotations.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  unitPrice: numeric('unit_price', { precision: 14, scale: 4 }).notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
});

export const salesOrders = pgTable('sales_orders', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  orderNumber: text('order_number').notNull().unique(),
  customerId: integer('customer_id').references(() => customers.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  quotationId: integer('quotation_id').references(() => quotations.id),
  orderDate: timestamp('order_date').defaultNow().notNull(),
  subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull().default('0'),
  taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  totalCogs: numeric('total_cogs', { precision: 14, scale: 2 }).notNull().default('0'),
  status: text('status').notNull().default('CONFIRMED'),
  // DRAFT, CONFIRMED, RESERVED, PICKING, PARTIAL_DISPATCH, DISPATCHED, DELIVERED, CANCELLED
  notes: text('notes'),
  createdBy: integer('created_by').references(() => users.id),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const salesOrderLines = pgTable('sales_order_lines', {
  id: serial('id').primaryKey(),
  salesOrderId: integer('sales_order_id').references(() => salesOrders.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  reservedQty: numeric('reserved_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  dispatchedQty: numeric('dispatched_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  unitPrice: numeric('unit_price', { precision: 14, scale: 4 }).notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
  lineCogs: numeric('line_cogs', { precision: 14, scale: 2 }).notNull().default('0'),
});

export const invoices = pgTable('invoices', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  customerId: integer('customer_id').references(() => customers.id).notNull(),
  salesOrderId: integer('sales_order_id').references(() => salesOrders.id),
  invoiceDate: timestamp('invoice_date').defaultNow().notNull(),
  dueDate: timestamp('due_date').notNull(),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  balanceDue: numeric('balance_due', { precision: 14, scale: 2 }).notNull(),
  status: text('status').notNull().default('UNPAID'), // UNPAID, PARTIAL, PAID, OVERDUE
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  paymentNumber: text('payment_number').notNull().unique(),
  invoiceId: integer('invoice_id').references(() => invoices.id).notNull(),
  customerId: integer('customer_id').references(() => customers.id).notNull(),
  paymentDate: timestamp('payment_date').defaultNow().notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  method: text('method').notNull().default('BANK_TRANSFER'),
  reference: text('reference'),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const returns = pgTable('returns', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  returnNumber: text('return_number').notNull().unique(),
  returnType: text('return_type').notNull(), // CUSTOMER_RETURN, SUPPLIER_RETURN
  productId: integer('product_id').references(() => products.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 4 }).notNull().default('0'),
  salesOrderId: integer('sales_order_id').references(() => salesOrders.id),
  purchaseOrderId: integer('purchase_order_id'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('COMPLETED'), // REQUESTED, APPROVED, COMPLETED, REJECTED
  inventoryTxId: integer('inventory_tx_id').references(() => inventoryTransactions.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Procurement

export const purchaseRequisitions = pgTable('purchase_requisitions', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  reqNumber: text('req_number').notNull().unique(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  requestedQty: numeric('requested_qty', { precision: 14, scale: 4 }).notNull(),
  estimatedUnitCost: numeric('estimated_unit_cost', { precision: 14, scale: 4 }).notNull().default('0'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING, APPROVED, CONVERTED, REJECTED
  requestedBy: integer('requested_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rfqs = pgTable('rfqs', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  rfqNumber: text('rfq_number').notNull().unique(),
  productId: integer('product_id').references(() => products.id).notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  status: text('status').notNull().default('OPEN'), // OPEN, COMPARED, AWARDED, CLOSED
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supplierQuotations = pgTable('supplier_quotations', {
  id: serial('id').primaryKey(),
  rfqId: integer('rfq_id').references(() => rfqs.id).notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id).notNull(),
  quotedUnitPrice: numeric('quoted_unit_price', { precision: 14, scale: 4 }).notNull(),
  leadTimeDays: integer('lead_time_days').notNull(),
  notes: text('notes'),
  isSelected: boolean('is_selected').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseOrders = pgTable('purchase_orders', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  poNumber: text('po_number').notNull().unique(),
  supplierId: integer('supplier_id').references(() => suppliers.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  orderDate: timestamp('order_date').defaultNow().notNull(),
  expectedDate: timestamp('expected_date'),
  subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull().default('0'),
  freightEstimate: numeric('freight_estimate', { precision: 14, scale: 2 }).notNull().default('0'),
  customsEstimate: numeric('customs_estimate', { precision: 14, scale: 2 }).notNull().default('0'),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  status: text('status').notNull().default('APPROVED'),
  // DRAFT, PENDING_APPROVAL, APPROVED, SENT, PARTIAL_RECEIPT, RECEIVED, CANCELLED
  notes: text('notes'),
  createdBy: integer('created_by').references(() => users.id),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseOrderLines = pgTable('purchase_order_lines', {
  id: serial('id').primaryKey(),
  purchaseOrderId: integer('purchase_order_id').references(() => purchaseOrders.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  receivedQty: numeric('received_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  unitCost: numeric('unit_cost', { precision: 14, scale: 4 }).notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
});

export const goodsReceipts = pgTable('goods_receipts', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  grnNumber: text('grn_number').notNull().unique(),
  purchaseOrderId: integer('purchase_order_id').references(() => purchaseOrders.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  receiptDate: timestamp('receipt_date').defaultNow().notNull(),
  freightTotal: numeric('freight_total', { precision: 14, scale: 2 }).notNull().default('0'),
  customsTotal: numeric('customs_total', { precision: 14, scale: 2 }).notNull().default('0'),
  insuranceTotal: numeric('insurance_total', { precision: 14, scale: 2 }).notNull().default('0'),
  otherCostTotal: numeric('other_cost_total', { precision: 14, scale: 2 }).notNull().default('0'),
  isEstimatedLandedCost: boolean('is_estimated_landed_cost').notNull().default(false),
  qcStatus: text('qc_status').notNull().default('PASSED'), // PENDING, PASSED, QUARANTINE, FAILED
  status: text('status').notNull().default('POSTED'),
  receivedBy: integer('received_by').references(() => users.id),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const goodsReceiptLines = pgTable('goods_receipt_lines', {
  id: serial('id').primaryKey(),
  goodsReceiptId: integer('goods_receipt_id').references(() => goodsReceipts.id).notNull(),
  poLineId: integer('po_line_id').references(() => purchaseOrderLines.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  quantityReceived: numeric('quantity_received', { precision: 14, scale: 4 }).notNull(),
  unitPurchaseCost: numeric('unit_purchase_cost', { precision: 14, scale: 4 }).notNull(),
  landedUnitCost: numeric('landed_unit_cost', { precision: 14, scale: 4 }).notNull(),
  inventoryTxId: integer('inventory_tx_id').references(() => inventoryTransactions.id),
});

export const qualityInspections = pgTable('quality_inspections', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  inspectionNumber: text('inspection_number').notNull().unique(),
  goodsReceiptId: integer('goods_receipt_id').references(() => goodsReceipts.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  inspectedQty: numeric('inspected_qty', { precision: 14, scale: 4 }).notNull(),
  passedQty: numeric('passed_qty', { precision: 14, scale: 4 }).notNull(),
  rejectedQty: numeric('rejected_qty', { precision: 14, scale: 4 }).notNull().default('0'),
  result: text('result').notNull().default('PASSED'), // PASSED, PARTIAL, FAILED
  notes: text('notes'),
  inspectedBy: integer('inspected_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supplierInvoices = pgTable('supplier_invoices', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  purchaseOrderId: integer('purchase_order_id').references(() => purchaseOrders.id).notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id).notNull(),
  invoiceDate: timestamp('invoice_date').defaultNow().notNull(),
  poAmount: numeric('po_amount', { precision: 14, scale: 2 }).notNull(),
  grnAmount: numeric('grn_amount', { precision: 14, scale: 2 }).notNull(),
  invoiceAmount: numeric('invoice_amount', { precision: 14, scale: 2 }).notNull(),
  varianceAmount: numeric('variance_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  matchStatus: text('match_status').notNull().default('MATCHED'), // MATCHED, VARIANCE_FLAGGED, APPROVED_WITH_VARIANCE
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Warehouse Operations & Logistics

export const pickingTasks = pgTable('picking_tasks', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  pickNumber: text('pick_number').notNull().unique(),
  waveNumber: text('wave_number'),
  salesOrderId: integer('sales_order_id').references(() => salesOrders.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  binCode: text('bin_code').notNull().default('A-01-01'),
  strategy: text('strategy').notNull().default('FIFO'),
  quantity: numeric('quantity', { precision: 14, scale: 4 }).notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING, IN_PROGRESS, PACKED, DISPATCHED
  assignedTo: text('assigned_to'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shipments = pgTable('shipments', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  shipmentNumber: text('shipment_number').notNull().unique(),
  direction: text('direction').notNull(), // INBOUND, OUTBOUND
  referenceDocType: text('reference_doc_type').notNull(), // PO, SO, TRANSFER
  referenceDocNumber: text('reference_doc_number').notNull(),
  carrier: text('carrier').notNull(),
  trackingNumber: text('tracking_number'),
  origin: text('origin').notNull(),
  destination: text('destination').notNull(),
  freightCost: numeric('freight_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  customsStatus: text('customs_status').notNull().default('NOT_APPLICABLE'), // NOT_APPLICABLE, PENDING, CLEARED, HELD
  eta: timestamp('eta'),
  deliveredAt: timestamp('delivered_at'),
  proofOfDelivery: text('proof_of_delivery'),
  status: text('status').notNull().default('IN_TRANSIT'), // PREPARING, IN_TRANSIT, CUSTOMS, DELAYED, DELIVERED
  isManualUpdate: boolean('is_manual_update').notNull().default(true),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shipmentEvents = pgTable('shipment_events', {
  id: serial('id').primaryKey(),
  shipmentId: integer('shipment_id').references(() => shipments.id).notNull(),
  eventDate: timestamp('event_date').defaultNow().notNull(),
  location: text('location').notNull(),
  status: text('status').notNull(),
  description: text('description').notNull(),
  updatedBy: text('updated_by').default('Manual entry'),
});

// 7. Data Hub, Forecasting & AI Intelligence

export const dataImports = pgTable('data_imports', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  importNumber: text('import_number').notNull().unique(),
  importType: text('import_type').notNull(), // OPENING_STOCK, PRODUCTS, CUSTOMERS, SUPPLIERS
  fileName: text('file_name').notNull(),
  totalRows: integer('total_rows').notNull().default(0),
  validRows: integer('valid_rows').notNull().default(0),
  errorRows: integer('error_rows').notNull().default(0),
  postedRows: integer('posted_rows').notNull().default(0),
  status: text('status').notNull().default('VALIDATED'), // VALIDATED, POSTED, FAILED
  errorReportJson: jsonb('error_report_json').$type<Array<{ row: number; field: string; message: string }>>().default([]),
  summaryJson: jsonb('summary_json').$type<Record<string, unknown>>().default({}),
  userId: integer('user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const forecasts = pgTable('forecasts', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  warehouseId: integer('warehouse_id').references(() => warehouses.id),
  forecastPeriod: text('forecast_period').notNull(), // e.g. 2027-01
  predictedQty: numeric('predicted_qty', { precision: 14, scale: 4 }).notNull(),
  lowerBound: numeric('lower_bound', { precision: 14, scale: 4 }).notNull(),
  upperBound: numeric('upper_bound', { precision: 14, scale: 4 }).notNull(),
  actualQty: numeric('actual_qty', { precision: 14, scale: 4 }),
  mapePct: numeric('mape_pct', { precision: 6, scale: 2 }),
  modelName: text('model_name').notNull(),
  modelVersion: text('model_version').notNull(),
  rationale: text('rationale'),
  generatedAt: timestamp('generated_at').defaultNow().notNull(),
});

export const aiRecommendations = pgTable('ai_recommendations', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id').references(() => organizations.id).notNull(),
  category: text('category').notNull(), // REPLENISHMENT, DEAD_STOCK, PRICING, SUPPLIER_RISK, ANOMALY
  severity: text('severity').notNull().default('MEDIUM'), // LOW, MEDIUM, HIGH
  title: text('title').notNull(),
  rationale: text('rationale').notNull(),
  recommendedAction: text('recommended_action').notNull(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().default({}),
  status: text('status').notNull().default('PENDING'), // PENDING, APPROVED, REJECTED
  reviewedBy: integer('reviewed_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});
