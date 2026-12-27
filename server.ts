import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, asc, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  aiRecommendations,
  approvalRequests,
  auditLogs,
  branches,
  crmLeads,
  customers,
  dataImports,
  fifoConsumptions,
  forecasts,
  goodsReceiptLines,
  goodsReceipts,
  inventoryCostLayers,
  inventoryReservations,
  inventoryTransactions,
  invoices,
  notifications,
  organizations,
  payments,
  pickingTasks,
  productCategories,
  products,
  purchaseOrderLines,
  purchaseOrders,
  purchaseRequisitions,
  qualityInspections,
  quotations,
  returns,
  rfqs,
  roles,
  salesOrderLines,
  salesOrders,
  shipmentEvents,
  shipments,
  stockBalances,
  stockCountLines,
  stockCounts,
  stockTransfers,
  supplierInvoices,
  supplierQuotations,
  suppliers,
  users,
  warehouseLocations,
  warehouses,
} from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createReservation,
  num,
  postInward,
  postOutward,
  reconcileWarehouseBalances,
  releaseReservation,
  reverseTransaction,
  round2,
  round4,
  runMandatoryInventoryTests,
  transferStock,
} from './src/services/inventoryEngine.ts';
import { ensureDemoDataSeeded } from './src/services/seedService.ts';
import { seedBigDemoData } from './src/services/bigDemoSeedService.ts';
import {
  ALLOWED_TTS_VOICES,
  generateBusinessInsight,
  generatePromoVideoScript,
  generatePromoVoiceover,
  type TtsVoice,
} from './src/lib/gemini.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '5mb' }));

function errMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'Unexpected server error.';
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'nexora' });
});

// Session & Bootstrap (demo seeding checked once per boot; queries run in parallel)
let demoSeedPromise: Promise<void> | null = null;
function ensureSeedsOnce(orgId: number, userId: number): Promise<void> {
  if (!demoSeedPromise) {
    demoSeedPromise = (async () => {
      await ensureDemoDataSeeded(orgId, userId);
      await seedBigDemoData(orgId, userId);
    })().catch((err) => {
      demoSeedPromise = null;
      throw err;
    });
  }
  return demoSeedPromise;
}

app.get('/api/session', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = req.userContext!;
    await ensureSeedsOnce(ctx.organizationId, ctx.id);

    const [[org], branchList, warehouseList, unreadNotifs, pendingApprovals] = await Promise.all([
      db.select().from(organizations).where(eq(organizations.id, ctx.organizationId)).limit(1),
      db.select().from(branches).where(eq(branches.organizationId, ctx.organizationId)),
      db
        .select()
        .from(warehouses)
        .where(eq(warehouses.organizationId, ctx.organizationId))
        .orderBy(asc(warehouses.id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(and(eq(notifications.organizationId, ctx.organizationId), eq(notifications.isRead, false))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(approvalRequests)
        .where(and(eq(approvalRequests.organizationId, ctx.organizationId), eq(approvalRequests.status, 'PENDING'))),
    ]);

    res.json({
      user: ctx,
      organization: org,
      branches: branchList,
      warehouses: warehouseList,
      unreadNotifications: unreadNotifs[0]?.count ?? 0,
      pendingApprovals: pendingApprovals[0]?.count ?? 0,
    });
  } catch (err) {
    console.error('Session bootstrap error:', err);
    res.status(500).json({ error: errMsg(err) });
  }
});

// Executive Control Tower Dashboard (derived strictly from live relational records)
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const whFilter = req.query.warehouseId ? Number(req.query.warehouseId) : null;

    const balRows = await db
      .select({
        productId: stockBalances.productId,
        warehouseId: stockBalances.warehouseId,
        closingQty: stockBalances.closingQty,
        availableQty: stockBalances.availableQty,
        reservedQty: stockBalances.reservedQty,
        totalValuation: stockBalances.totalValuation,
        skuCode: products.skuCode,
        productName: products.name,
        reorderLevel: products.reorderLevel,
        safetyStock: products.safetyStock,
        avgDailyDemand: products.avgDailyDemand,
        sellingPrice: products.sellingPrice,
        warehouseCode: warehouses.code,
      })
      .from(stockBalances)
      .innerJoin(products, eq(stockBalances.productId, products.id))
      .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
      .where(eq(stockBalances.organizationId, orgId));

    const filteredBalances = whFilter ? balRows.filter((b) => b.warehouseId === whFilter) : balRows;

    const totalInventoryValue = filteredBalances.reduce((s, b) => s + num(b.totalValuation), 0);
    const totalPhysicalUnits = filteredBalances.reduce((s, b) => s + num(b.closingQty), 0);
    const totalAvailableUnits = filteredBalances.reduce((s, b) => s + num(b.availableQty), 0);
    const totalReservedUnits = filteredBalances.reduce((s, b) => s + num(b.reservedQty), 0);

    // Reorder alerts across filtered balances
    const lowStockItems = filteredBalances
      .filter((b) => b.warehouseCode === 'WH-DXB' || whFilter)
      .filter((b) => num(b.availableQty) <= num(b.reorderLevel))
      .map((b) => ({
        productId: b.productId,
        skuCode: b.skuCode,
        productName: b.productName,
        warehouseCode: b.warehouseCode,
        availableQty: num(b.availableQty),
        reorderLevel: num(b.reorderLevel),
        daysOfCover: num(b.avgDailyDemand) > 0 ? Math.round(num(b.availableQty) / num(b.avgDailyDemand)) : 999,
      }));

    // Stock ageing strictly from open FIFO cost layers
    const layerRows = await db
      .select({
        remainingQty: inventoryCostLayers.remainingQty,
        landedUnitCost: inventoryCostLayers.landedUnitCost,
        receiptDate: inventoryCostLayers.receiptDate,
        warehouseId: inventoryCostLayers.warehouseId,
      })
      .from(inventoryCostLayers)
      .where(and(eq(inventoryCostLayers.organizationId, orgId), eq(inventoryCostLayers.status, 'OPEN')));

    const filteredLayers = whFilter ? layerRows.filter((l) => l.warehouseId === whFilter) : layerRows;
    const buckets: Record<string, number> = {
      '0-30d': 0,
      '31-60d': 0,
      '61-90d': 0,
      '91-180d': 0,
      '181-365d': 0,
      '>365d': 0,
    };
    const now = Date.now();
    let deadStockValue = 0;
    for (const l of filteredLayers) {
      const val = num(l.remainingQty) * num(l.landedUnitCost);
      const ageDays = Math.floor((now - new Date(l.receiptDate).getTime()) / 86400000);
      if (ageDays <= 30) buckets['0-30d'] += val;
      else if (ageDays <= 60) buckets['31-60d'] += val;
      else if (ageDays <= 90) buckets['61-90d'] += val;
      else if (ageDays <= 180) buckets['91-180d'] += val;
      else if (ageDays <= 365) buckets['181-365d'] += val;
      else {
        buckets['>365d'] += val;
        deadStockValue += val;
      }
    }

    // Sales & Revenue
    const soRows = await db.select().from(salesOrders).where(eq(salesOrders.organizationId, orgId));
    const totalRevenue = soRows.reduce((s, o) => s + num(o.totalAmount), 0);
    const totalCogs = soRows.reduce((s, o) => s + num(o.totalCogs), 0);
    const avgOrderValue = soRows.length > 0 ? totalRevenue / soRows.length : 0;

    // Procurement
    const poRows = await db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId));
    const openPos = poRows.filter((p) => !['RECEIVED', 'CANCELLED'].includes(p.status));
    const overduePos = openPos.filter((p) => p.expectedDate && new Date(p.expectedDate).getTime() < now);
    const totalPoValue = poRows.reduce((s, p) => s + num(p.totalAmount), 0);

    // Logistics
    const shpRows = await db.select().from(shipments).where(eq(shipments.organizationId, orgId));
    const inTransitShipments = shpRows.filter((s) => s.status === 'IN_TRANSIT' || s.status === 'CUSTOMS').length;
    const delayedShipments = shpRows.filter((s) => s.status === 'DELAYED').length;

    // Finance / AR
    const invRows = await db.select().from(invoices).where(eq(invoices.organizationId, orgId));
    const totalReceivables = invRows.reduce((s, i) => s + num(i.balanceDue), 0);
    const overdueReceivables = invRows
      .filter((i) => i.status === 'OVERDUE' || (num(i.balanceDue) > 0 && new Date(i.dueDate).getTime() < now))
      .reduce((s, i) => s + num(i.balanceDue), 0);

    // Pending Approvals
    const approvals = await db
      .select()
      .from(approvalRequests)
      .where(and(eq(approvalRequests.organizationId, orgId), eq(approvalRequests.status, 'PENDING')))
      .orderBy(desc(approvalRequests.requestedAt));

    // Stock valuation by warehouse
    const byWarehouseMap = new Map<string, { warehouse: string; valuation: number; units: number }>();
    for (const b of balRows) {
      const cur = byWarehouseMap.get(b.warehouseCode) ?? { warehouse: b.warehouseCode, valuation: 0, units: 0 };
      cur.valuation += num(b.totalValuation);
      cur.units += num(b.closingQty);
      byWarehouseMap.set(b.warehouseCode, cur);
    }

    // Recent ledger activity
    const recentTx = await db
      .select({
        id: inventoryTransactions.id,
        transactionNumber: inventoryTransactions.transactionNumber,
        transactionDate: inventoryTransactions.transactionDate,
        movementType: inventoryTransactions.movementType,
        direction: inventoryTransactions.direction,
        quantity: inventoryTransactions.quantity,
        totalValuation: inventoryTransactions.totalValuation,
        referenceNumber: inventoryTransactions.referenceNumber,
        status: inventoryTransactions.status,
        skuCode: products.skuCode,
        warehouseCode: warehouses.code,
      })
      .from(inventoryTransactions)
      .innerJoin(products, eq(inventoryTransactions.productId, products.id))
      .innerJoin(warehouses, eq(inventoryTransactions.warehouseId, warehouses.id))
      .where(eq(inventoryTransactions.organizationId, orgId))
      .orderBy(desc(inventoryTransactions.id))
      .limit(8);

    const grossMargin = totalRevenue > 0 ? ((totalRevenue - totalCogs) / totalRevenue) * 100 : 0;
    const gmroi = totalInventoryValue > 0 ? ((totalRevenue - totalCogs) * 4) / totalInventoryValue : 0;

    res.json({
      hasDemoData: true,
      kpis: {
        totalInventoryValue,
        totalPhysicalUnits,
        totalAvailableUnits,
        totalReservedUnits,
        deadStockValue,
        lowStockCount: lowStockItems.length,
        totalRevenue,
        totalCogs,
        avgOrderValue,
        grossMarginPct: grossMargin,
        gmroi,
        openPoCount: openPos.length,
        overduePoCount: overduePos.length,
        totalPoValue,
        inTransitShipments,
        delayedShipments,
        totalReceivables,
        overdueReceivables,
      },
      ageingBuckets: Object.entries(buckets).map(([bucket, value]) => ({
        bucket,
        value: Math.round(value * 100) / 100,
      })),
      warehouseValuation: Array.from(byWarehouseMap.values()),
      lowStockItems,
      pendingApprovals: approvals,
      recentTransactions: recentTx,
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: errMsg(err) });
  }
});

// ======================== INVENTORY ENGINE ========================

app.get('/api/inventory/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const rows = await db
      .select({
        id: products.id,
        skuCode: products.skuCode,
        partNumber: products.partNumber,
        oemPartNumber: products.oemPartNumber,
        name: products.name,
        brand: products.brand,
        categoryId: products.categoryId,
        categoryName: productCategories.name,
        uom: products.uom,
        vehicleMake: products.vehicleMake,
        vehicleModel: products.vehicleModel,
        modelYear: products.modelYear,
        engineCompatibility: products.engineCompatibility,
        purchasePrice: products.purchasePrice,
        landedCost: products.landedCost,
        sellingPrice: products.sellingPrice,
        minSellingPrice: products.minSellingPrice,
        reorderLevel: products.reorderLevel,
        safetyStock: products.safetyStock,
        maxStock: products.maxStock,
        moq: products.moq,
        leadTimeDays: products.leadTimeDays,
        avgDailyDemand: products.avgDailyDemand,
        demandCv: products.demandCv,
        abcClass: products.abcClass,
        xyzClass: products.xyzClass,
        fsnClass: products.fsnClass,
        status: products.status,
        isDemo: products.isDemo,
      })
      .from(products)
      .leftJoin(productCategories, eq(products.categoryId, productCategories.id))
      .where(eq(products.organizationId, orgId))
      .orderBy(asc(products.skuCode));

    const categories = await db
      .select()
      .from(productCategories)
      .where(eq(productCategories.organizationId, orgId));

    res.json({ products: rows, categories });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

const createProductSchema = z.object({
  skuCode: z.string().min(2).max(60),
  partNumber: z.string().min(1).max(60),
  oemPartNumber: z.string().optional(),
  name: z.string().min(2).max(200),
  brand: z.string().min(1).max(80),
  categoryId: z.number().int().positive().optional(),
  vehicleMake: z.string().optional(),
  vehicleModel: z.string().optional(),
  uom: z.string().default('PCS'),
  purchasePrice: z.number().min(0),
  sellingPrice: z.number().min(0),
  reorderLevel: z.number().min(0).default(10),
  safetyStock: z.number().min(0).default(5),
  moq: z.number().min(1).default(10),
  leadTimeDays: z.number().int().min(1).default(14),
});

app.post('/api/inventory/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }
    const d = parsed.data;
    const [created] = await db
      .insert(products)
      .values({
        organizationId: req.userContext!.organizationId,
        skuCode: d.skuCode.trim().toUpperCase(),
        partNumber: d.partNumber.trim(),
        oemPartNumber: d.oemPartNumber ?? null,
        name: d.name.trim(),
        brand: d.brand.trim(),
        categoryId: d.categoryId ?? null,
        vehicleMake: d.vehicleMake ?? null,
        vehicleModel: d.vehicleModel ?? null,
        uom: d.uom,
        purchasePrice: round4(d.purchasePrice),
        landedCost: round4(d.purchasePrice),
        standardCost: round4(d.purchasePrice),
        sellingPrice: round4(d.sellingPrice),
        minSellingPrice: round4(d.sellingPrice * 0.85),
        reorderLevel: round4(d.reorderLevel),
        safetyStock: round4(d.safetyStock),
        moq: round4(d.moq),
        leadTimeDays: d.leadTimeDays,
        isDemo: false,
      })
      .returning();

    res.status(201).json({ product: created });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.get('/api/inventory/balances', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const rows = await db
      .select({
        id: stockBalances.id,
        productId: stockBalances.productId,
        skuCode: products.skuCode,
        productName: products.name,
        brand: products.brand,
        warehouseId: stockBalances.warehouseId,
        warehouseCode: warehouses.code,
        warehouseName: warehouses.name,
        openingQty: stockBalances.openingQty,
        inwardQty: stockBalances.inwardQty,
        outwardQty: stockBalances.outwardQty,
        availableQty: stockBalances.availableQty,
        reservedQty: stockBalances.reservedQty,
        allocatedQty: stockBalances.allocatedQty,
        inTransitQty: stockBalances.inTransitQty,
        damagedQty: stockBalances.damagedQty,
        quarantinedQty: stockBalances.quarantinedQty,
        returnedQty: stockBalances.returnedQty,
        closingQty: stockBalances.closingQty,
        totalValuation: stockBalances.totalValuation,
        reorderLevel: products.reorderLevel,
        lastMovementDate: stockBalances.lastMovementDate,
        lastSalesDate: stockBalances.lastSalesDate,
      })
      .from(stockBalances)
      .innerJoin(products, eq(stockBalances.productId, products.id))
      .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
      .where(eq(stockBalances.organizationId, orgId))
      .orderBy(asc(products.skuCode), asc(warehouses.code));

    res.json({ balances: rows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.get('/api/inventory/ledger', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const rows = await db
      .select({
        id: inventoryTransactions.id,
        transactionNumber: inventoryTransactions.transactionNumber,
        transactionDate: inventoryTransactions.transactionDate,
        movementType: inventoryTransactions.movementType,
        direction: inventoryTransactions.direction,
        productId: inventoryTransactions.productId,
        skuCode: products.skuCode,
        productName: products.name,
        warehouseId: inventoryTransactions.warehouseId,
        warehouseCode: warehouses.code,
        quantity: inventoryTransactions.quantity,
        unitCost: inventoryTransactions.unitCost,
        totalValuation: inventoryTransactions.totalValuation,
        sourceDocType: inventoryTransactions.sourceDocType,
        referenceNumber: inventoryTransactions.referenceNumber,
        relatedTransactionId: inventoryTransactions.relatedTransactionId,
        isReversal: inventoryTransactions.isReversal,
        reversedTransactionId: inventoryTransactions.reversedTransactionId,
        status: inventoryTransactions.status,
        notes: inventoryTransactions.notes,
        isDemo: inventoryTransactions.isDemo,
      })
      .from(inventoryTransactions)
      .innerJoin(products, eq(inventoryTransactions.productId, products.id))
      .innerJoin(warehouses, eq(inventoryTransactions.warehouseId, warehouses.id))
      .where(eq(inventoryTransactions.organizationId, orgId))
      .orderBy(desc(inventoryTransactions.transactionDate), desc(inventoryTransactions.id))
      .limit(500);

    res.json({ transactions: rows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.get('/api/inventory/stock-card/:productId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const productId = Number(req.params.productId);
    const warehouseId = req.query.warehouseId ? Number(req.query.warehouseId) : null;

    const conditions = [
      eq(inventoryTransactions.organizationId, orgId),
      eq(inventoryTransactions.productId, productId),
    ];
    if (warehouseId) conditions.push(eq(inventoryTransactions.warehouseId, warehouseId));

    const txs = await db
      .select({
        id: inventoryTransactions.id,
        transactionNumber: inventoryTransactions.transactionNumber,
        transactionDate: inventoryTransactions.transactionDate,
        movementType: inventoryTransactions.movementType,
        direction: inventoryTransactions.direction,
        warehouseCode: warehouses.code,
        quantity: inventoryTransactions.quantity,
        unitCost: inventoryTransactions.unitCost,
        totalValuation: inventoryTransactions.totalValuation,
        referenceNumber: inventoryTransactions.referenceNumber,
        status: inventoryTransactions.status,
        isReversal: inventoryTransactions.isReversal,
        notes: inventoryTransactions.notes,
      })
      .from(inventoryTransactions)
      .innerJoin(warehouses, eq(inventoryTransactions.warehouseId, warehouses.id))
      .where(and(...conditions))
      .orderBy(asc(inventoryTransactions.transactionDate), asc(inventoryTransactions.id));

    let runningBalance = 0;
    const card = txs.map((t) => {
      const q = num(t.quantity);
      const inward = t.direction === 'IN' ? q : 0;
      const outward = t.direction === 'OUT' ? q : 0;
      runningBalance += inward - outward;
      return {
        ...t,
        inward,
        outward,
        runningBalance,
      };
    });

    res.json({ stockCard: card, closingBalance: runningBalance });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.get('/api/inventory/fifo-layers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const rows = await db
      .select({
        id: inventoryCostLayers.id,
        productId: inventoryCostLayers.productId,
        skuCode: products.skuCode,
        productName: products.name,
        warehouseCode: warehouses.code,
        sourceTxNumber: inventoryTransactions.transactionNumber,
        referenceNumber: inventoryTransactions.referenceNumber,
        receiptDate: inventoryCostLayers.receiptDate,
        originalQty: inventoryCostLayers.originalQty,
        remainingQty: inventoryCostLayers.remainingQty,
        unitPurchaseCost: inventoryCostLayers.unitPurchaseCost,
        freightCostPerUnit: inventoryCostLayers.freightCostPerUnit,
        customsCostPerUnit: inventoryCostLayers.customsCostPerUnit,
        insuranceCostPerUnit: inventoryCostLayers.insuranceCostPerUnit,
        otherCostPerUnit: inventoryCostLayers.otherCostPerUnit,
        landedUnitCost: inventoryCostLayers.landedUnitCost,
        isEstimatedLandedCost: inventoryCostLayers.isEstimatedLandedCost,
        status: inventoryCostLayers.status,
      })
      .from(inventoryCostLayers)
      .innerJoin(products, eq(inventoryCostLayers.productId, products.id))
      .innerJoin(warehouses, eq(inventoryCostLayers.warehouseId, warehouses.id))
      .innerJoin(inventoryTransactions, eq(inventoryCostLayers.sourceTransactionId, inventoryTransactions.id))
      .where(eq(inventoryCostLayers.organizationId, orgId))
      .orderBy(asc(inventoryCostLayers.receiptDate), asc(inventoryCostLayers.id));

    const enriched = rows.map((r) => {
      const ageDays = Math.floor((Date.now() - new Date(r.receiptDate).getTime()) / 86400000);
      let ageBucket = '0–30 days';
      if (ageDays > 365) ageBucket = 'Above 365 days';
      else if (ageDays > 180) ageBucket = '181–365 days';
      else if (ageDays > 90) ageBucket = '91–180 days';
      else if (ageDays > 60) ageBucket = '61–90 days';
      else if (ageDays > 30) ageBucket = '31–60 days';

      const remainingVal = num(r.remainingQty) * num(r.landedUnitCost);
      let action = 'Monitor normally';
      if (ageDays > 365) action = 'Liquidate / Clearance promo';
      else if (ageDays > 180) action = 'Bundle discount / Stop reorder';
      else if (ageDays > 90) action = 'Review demand velocity';

      return { ...r, ageDays, ageBucket, remainingValue: remainingVal, recommendedAction: action };
    });

    res.json({ layers: enriched });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.get('/api/inventory/reservations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const rows = await db
      .select({
        id: inventoryReservations.id,
        reservationNumber: inventoryReservations.reservationNumber,
        productId: inventoryReservations.productId,
        skuCode: products.skuCode,
        productName: products.name,
        warehouseCode: warehouses.code,
        sourceDocType: inventoryReservations.sourceDocType,
        referenceNumber: inventoryReservations.referenceNumber,
        quantity: inventoryReservations.quantity,
        fulfilledQty: inventoryReservations.fulfilledQty,
        status: inventoryReservations.status,
        notes: inventoryReservations.notes,
        createdAt: inventoryReservations.createdAt,
      })
      .from(inventoryReservations)
      .innerJoin(products, eq(inventoryReservations.productId, products.id))
      .innerJoin(warehouses, eq(inventoryReservations.warehouseId, warehouses.id))
      .where(eq(inventoryReservations.organizationId, orgId))
      .orderBy(desc(inventoryReservations.id));

    res.json({ reservations: rows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/inventory/inward', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      productId: z.number().int().positive(),
      warehouseId: z.number().int().positive(),
      movementType: z.enum(['OPENING_STOCK', 'PURCHASE_RECEIPT', 'GRN', 'CUSTOMER_RETURN', 'ADJUSTMENT_IN']),
      quantity: z.number().positive(),
      unitPurchaseCost: z.number().min(0),
      freightCostPerUnit: z.number().min(0).optional(),
      customsCostPerUnit: z.number().min(0).optional(),
      insuranceCostPerUnit: z.number().min(0).optional(),
      referenceNumber: z.string().min(1),
      idempotencyKey: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }
    const d = parsed.data;
    const out = await postInward({
      organizationId: req.userContext!.organizationId,
      productId: d.productId,
      warehouseId: d.warehouseId,
      movementType: d.movementType,
      quantity: d.quantity,
      unitPurchaseCost: d.unitPurchaseCost,
      freightCostPerUnit: d.freightCostPerUnit,
      customsCostPerUnit: d.customsCostPerUnit,
      insuranceCostPerUnit: d.insuranceCostPerUnit,
      sourceDocType: d.movementType === 'OPENING_STOCK' ? 'OPENING' : 'MANUAL',
      referenceNumber: d.referenceNumber,
      idempotencyKey: d.idempotencyKey ?? null,
      userId: req.userContext!.id,
      userEmail: req.userContext!.email,
      notes: d.notes ?? null,
    });
    res.status(201).json(out);
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/inventory/outward', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      productId: z.number().int().positive(),
      warehouseId: z.number().int().positive(),
      movementType: z.enum(['SALES_DISPATCH', 'SUPPLIER_RETURN', 'DAMAGE_WRITEOFF', 'ADJUSTMENT_OUT']),
      quantity: z.number().positive(),
      referenceNumber: z.string().min(1),
      idempotencyKey: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }
    const d = parsed.data;
    const out = await postOutward({
      organizationId: req.userContext!.organizationId,
      productId: d.productId,
      warehouseId: d.warehouseId,
      movementType: d.movementType,
      quantity: d.quantity,
      sourceDocType: 'MANUAL',
      referenceNumber: d.referenceNumber,
      idempotencyKey: d.idempotencyKey ?? null,
      userId: req.userContext!.id,
      userEmail: req.userContext!.email,
      notes: d.notes ?? null,
    });
    res.status(201).json(out);
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/inventory/transfer', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      productId: z.number().int().positive(),
      sourceWarehouseId: z.number().int().positive(),
      destWarehouseId: z.number().int().positive(),
      quantity: z.number().positive(),
      referenceNumber: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }
    const out = await transferStock({
      organizationId: req.userContext!.organizationId,
      ...parsed.data,
      userId: req.userContext!.id,
      userEmail: req.userContext!.email,
    });
    res.status(201).json(out);
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/inventory/reservations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      productId: z.number().int().positive(),
      warehouseId: z.number().int().positive(),
      quantity: z.number().positive(),
      referenceNumber: z.string().min(1),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }
    const out = await createReservation({
      organizationId: req.userContext!.organizationId,
      productId: parsed.data.productId,
      warehouseId: parsed.data.warehouseId,
      quantity: parsed.data.quantity,
      sourceDocType: 'MANUAL',
      sourceDocId: `RES-${Date.now()}`,
      referenceNumber: parsed.data.referenceNumber,
      notes: parsed.data.notes,
      userId: req.userContext!.id,
      userEmail: req.userContext!.email,
    });
    res.status(201).json(out);
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/inventory/reservations/:id/release', requireAuth, async (req: AuthRequest, res) => {
  try {
    const out = await releaseReservation(
      Number(req.params.id),
      req.userContext!.id,
      req.userContext!.email,
    );
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/inventory/transactions/:id/reverse', requireAuth, async (req: AuthRequest, res) => {
  try {
    const reason = String(req.body?.reason ?? 'Authorized manual reversal').trim();
    const out = await reverseTransaction(
      Number(req.params.id),
      reason,
      req.userContext!.id,
      req.userContext!.email,
    );
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.get('/api/inventory/reconcile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const results = await reconcileWarehouseBalances(req.userContext!.organizationId);
    res.json({
      allReconciled: results.every((r) => r.isReconciled),
      records: results,
    });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/inventory/run-tests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const suite = await runMandatoryInventoryTests(req.userContext!.organizationId, req.userContext!.id);
    res.json(suite);
  } catch (err) {
    console.error('Test suite error:', err);
    res.status(500).json({ error: errMsg(err) });
  }
});

app.get('/api/inventory/transfers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const rows = await db
      .select()
      .from(stockTransfers)
      .where(eq(stockTransfers.organizationId, orgId))
      .orderBy(desc(stockTransfers.id));
    res.json({ transfers: rows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.get('/api/inventory/counts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const counts = await db
      .select({
        id: stockCounts.id,
        countNumber: stockCounts.countNumber,
        warehouseId: stockCounts.warehouseId,
        warehouseCode: warehouses.code,
        countType: stockCounts.countType,
        isBlind: stockCounts.isBlind,
        status: stockCounts.status,
        notes: stockCounts.notes,
        createdAt: stockCounts.createdAt,
        postedAt: stockCounts.postedAt,
      })
      .from(stockCounts)
      .innerJoin(warehouses, eq(stockCounts.warehouseId, warehouses.id))
      .where(eq(stockCounts.organizationId, orgId))
      .orderBy(desc(stockCounts.id));

    const lines = await db
      .select({
        id: stockCountLines.id,
        countId: stockCountLines.countId,
        productId: stockCountLines.productId,
        skuCode: products.skuCode,
        productName: products.name,
        systemQty: stockCountLines.systemQty,
        countedQty: stockCountLines.countedQty,
        varianceQty: stockCountLines.varianceQty,
        unitCost: stockCountLines.unitCost,
        varianceValue: stockCountLines.varianceValue,
      })
      .from(stockCountLines)
      .innerJoin(products, eq(stockCountLines.productId, products.id));

    res.json({ counts: counts.map((c) => ({ ...c, lines: lines.filter((l) => l.countId === c.id) })) });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/inventory/counts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      warehouseId: z.number().int().positive(),
      productId: z.number().int().positive(),
      countedQty: z.number().min(0),
      isBlind: z.boolean().default(false),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid count parameters.' });
      return;
    }
    const d = parsed.data;
    const orgId = req.userContext!.organizationId;
    const [bal] = await db
      .select()
      .from(stockBalances)
      .where(and(eq(stockBalances.productId, d.productId), eq(stockBalances.warehouseId, d.warehouseId)))
      .limit(1);
    const [prod] = await db.select().from(products).where(eq(products.id, d.productId)).limit(1);
    const systemQty = num(bal?.closingQty);
    const varianceQty = d.countedQty - systemQty;
    const unitCost = num(prod?.landedCost || prod?.purchasePrice);
    const varianceVal = varianceQty * unitCost;
    const countNumber = `CNT-${Date.now().toString(36).toUpperCase()}`;

    const [cnt] = await db
      .insert(stockCounts)
      .values({
        organizationId: orgId,
        countNumber,
        warehouseId: d.warehouseId,
        countType: 'CYCLE',
        isBlind: d.isBlind,
        status: 'PENDING_APPROVAL',
        notes: d.notes ?? null,
        createdBy: req.userContext!.id,
      })
      .returning();

    await db.insert(stockCountLines).values({
      countId: cnt.id,
      productId: d.productId,
      systemQty: round4(systemQty),
      countedQty: round4(d.countedQty),
      varianceQty: round4(varianceQty),
      unitCost: round4(unitCost),
      varianceValue: round4(varianceVal),
    });

    await db.insert(approvalRequests).values({
      organizationId: orgId,
      requestType: 'STOCK_ADJUSTMENT',
      entityType: 'stock_count',
      entityId: cnt.id,
      referenceNumber: countNumber,
      title: `Approve stock count variance (${varianceQty >= 0 ? '+' : ''}${varianceQty} units)`,
      description: `${prod?.skuCode ?? 'SKU'} physical count recorded ${d.countedQty} vs system ${systemQty}.`,
      amountValue: round2(Math.abs(varianceVal)),
      status: 'PENDING',
      requestedBy: req.userContext!.id,
    });

    res.status(201).json({ count: cnt, varianceQty, varianceVal });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

// ======================== WAREHOUSE ========================

app.get('/api/warehouses/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const whs = await db.select().from(warehouses).where(eq(warehouses.organizationId, orgId));
    const locs = await db.select().from(warehouseLocations);
    const picks = await db
      .select({
        id: pickingTasks.id,
        pickNumber: pickingTasks.pickNumber,
        waveNumber: pickingTasks.waveNumber,
        binCode: pickingTasks.binCode,
        strategy: pickingTasks.strategy,
        quantity: pickingTasks.quantity,
        status: pickingTasks.status,
        assignedTo: pickingTasks.assignedTo,
        skuCode: products.skuCode,
        productName: products.name,
        orderNumber: salesOrders.orderNumber,
        warehouseCode: warehouses.code,
      })
      .from(pickingTasks)
      .innerJoin(products, eq(pickingTasks.productId, products.id))
      .innerJoin(salesOrders, eq(pickingTasks.salesOrderId, salesOrders.id))
      .innerJoin(warehouses, eq(pickingTasks.warehouseId, warehouses.id))
      .where(eq(pickingTasks.organizationId, orgId))
      .orderBy(desc(pickingTasks.id));

    res.json({ warehouses: whs, locations: locs, pickingTasks: picks });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/warehouses/picking-tasks/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const status = String(req.body?.status ?? '');
    if (!['PENDING', 'IN_PROGRESS', 'PACKED', 'DISPATCHED'].includes(status)) {
      res.status(400).json({ error: 'Invalid picking status.' });
      return;
    }
    const [updated] = await db
      .update(pickingTasks)
      .set({ status })
      .where(eq(pickingTasks.id, Number(req.params.id)))
      .returning();
    res.json({ task: updated });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

// ======================== PROCUREMENT ========================

app.get('/api/procurement/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const sups = await db.select().from(suppliers).where(eq(suppliers.organizationId, orgId));
    const reqs = await db
      .select({
        id: purchaseRequisitions.id,
        reqNumber: purchaseRequisitions.reqNumber,
        requestedQty: purchaseRequisitions.requestedQty,
        estimatedUnitCost: purchaseRequisitions.estimatedUnitCost,
        reason: purchaseRequisitions.reason,
        status: purchaseRequisitions.status,
        skuCode: products.skuCode,
        warehouseCode: warehouses.code,
        createdAt: purchaseRequisitions.createdAt,
      })
      .from(purchaseRequisitions)
      .innerJoin(products, eq(purchaseRequisitions.productId, products.id))
      .innerJoin(warehouses, eq(purchaseRequisitions.warehouseId, warehouses.id))
      .where(eq(purchaseRequisitions.organizationId, orgId))
      .orderBy(desc(purchaseRequisitions.id));

    const rfqRows = await db
      .select({
        id: rfqs.id,
        rfqNumber: rfqs.rfqNumber,
        quantity: rfqs.quantity,
        status: rfqs.status,
        skuCode: products.skuCode,
        productName: products.name,
      })
      .from(rfqs)
      .innerJoin(products, eq(rfqs.productId, products.id))
      .where(eq(rfqs.organizationId, orgId));

    const supQuotes = await db
      .select({
        id: supplierQuotations.id,
        rfqId: supplierQuotations.rfqId,
        supplierName: suppliers.name,
        quotedUnitPrice: supplierQuotations.quotedUnitPrice,
        leadTimeDays: supplierQuotations.leadTimeDays,
        notes: supplierQuotations.notes,
        isSelected: supplierQuotations.isSelected,
      })
      .from(supplierQuotations)
      .innerJoin(suppliers, eq(supplierQuotations.supplierId, suppliers.id));

    const pos = await db
      .select({
        id: purchaseOrders.id,
        poNumber: purchaseOrders.poNumber,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        warehouseId: purchaseOrders.warehouseId,
        warehouseCode: warehouses.code,
        orderDate: purchaseOrders.orderDate,
        expectedDate: purchaseOrders.expectedDate,
        totalAmount: purchaseOrders.totalAmount,
        status: purchaseOrders.status,
        notes: purchaseOrders.notes,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .innerJoin(warehouses, eq(purchaseOrders.warehouseId, warehouses.id))
      .where(eq(purchaseOrders.organizationId, orgId))
      .orderBy(desc(purchaseOrders.id));

    const poLines = await db
      .select({
        id: purchaseOrderLines.id,
        purchaseOrderId: purchaseOrderLines.purchaseOrderId,
        productId: purchaseOrderLines.productId,
        skuCode: products.skuCode,
        quantity: purchaseOrderLines.quantity,
        receivedQty: purchaseOrderLines.receivedQty,
        unitCost: purchaseOrderLines.unitCost,
      })
      .from(purchaseOrderLines)
      .innerJoin(products, eq(purchaseOrderLines.productId, products.id));

    const sinvs = await db
      .select({
        id: supplierInvoices.id,
        invoiceNumber: supplierInvoices.invoiceNumber,
        poNumber: purchaseOrders.poNumber,
        supplierName: suppliers.name,
        poAmount: supplierInvoices.poAmount,
        grnAmount: supplierInvoices.grnAmount,
        invoiceAmount: supplierInvoices.invoiceAmount,
        varianceAmount: supplierInvoices.varianceAmount,
        matchStatus: supplierInvoices.matchStatus,
      })
      .from(supplierInvoices)
      .innerJoin(purchaseOrders, eq(supplierInvoices.purchaseOrderId, purchaseOrders.id))
      .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(eq(supplierInvoices.organizationId, orgId));

    res.json({
      suppliers: sups,
      requisitions: reqs,
      rfqs: rfqRows.map((r) => ({ ...r, quotes: supQuotes.filter((q) => q.rfqId === r.id) })),
      purchaseOrders: pos.map((p) => ({ ...p, lines: poLines.filter((l) => l.purchaseOrderId === p.id) })),
      supplierInvoices: sinvs,
    });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/procurement/purchase-orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      supplierId: z.number().int().positive(),
      warehouseId: z.number().int().positive(),
      productId: z.number().int().positive(),
      quantity: z.number().positive(),
      unitCost: z.number().positive(),
      freightEstimate: z.number().min(0).default(0),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid purchase order input.' });
      return;
    }
    const d = parsed.data;
    const subtotal = d.quantity * d.unitCost;
    const total = subtotal + d.freightEstimate;
    const poNumber = `PO-${Date.now().toString(36).toUpperCase()}`;

    const [po] = await db
      .insert(purchaseOrders)
      .values({
        organizationId: req.userContext!.organizationId,
        poNumber,
        supplierId: d.supplierId,
        warehouseId: d.warehouseId,
        expectedDate: new Date(Date.now() + 18 * 86400000),
        subtotal: round2(subtotal),
        freightEstimate: round2(d.freightEstimate),
        totalAmount: round2(total),
        status: 'APPROVED',
        notes: d.notes ?? null,
        createdBy: req.userContext!.id,
      })
      .returning();

    await db.insert(purchaseOrderLines).values({
      purchaseOrderId: po.id,
      productId: d.productId,
      quantity: round4(d.quantity),
      receivedQty: '0',
      unitCost: round4(d.unitCost),
      lineTotal: round2(subtotal),
    });

    res.status(201).json({ purchaseOrder: po });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/procurement/purchase-orders/:id/receive', requireAuth, async (req: AuthRequest, res) => {
  try {
    const poId = Number(req.params.id);
    const freightPerUnit = Number(req.body?.freightPerUnit ?? 0);
    const customsPerUnit = Number(req.body?.customsPerUnit ?? 0);
    const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId)).limit(1);
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    const lines = await db.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.purchaseOrderId, po.id));
    if (lines.length === 0) {
      res.status(400).json({ error: 'Purchase order has no line items to receive.' });
      return;
    }

    const grnNumber = `GRN-${Date.now().toString(36).toUpperCase()}`;
    const [grn] = await db
      .insert(goodsReceipts)
      .values({
        organizationId: po.organizationId,
        grnNumber,
        purchaseOrderId: po.id,
        warehouseId: po.warehouseId,
        qcStatus: 'PASSED',
        status: 'POSTED',
        receivedBy: req.userContext!.id,
      })
      .returning();

    for (const line of lines) {
      const remaining = num(line.quantity) - num(line.receivedQty);
      if (remaining <= 0) continue;
      const inRes = await postInward({
        organizationId: po.organizationId,
        productId: line.productId,
        warehouseId: po.warehouseId,
        movementType: 'GRN',
        quantity: remaining,
        unitPurchaseCost: num(line.unitCost),
        freightCostPerUnit: freightPerUnit,
        customsCostPerUnit: customsPerUnit,
        sourceDocType: 'GRN',
        sourceDocId: `${grn.id}-${line.id}`,
        referenceNumber: grnNumber,
        idempotencyKey: `GRN-${po.id}-${line.id}-${grn.id}`,
        userId: req.userContext!.id,
        userEmail: req.userContext!.email,
      });
      await db
        .update(purchaseOrderLines)
        .set({ receivedQty: line.quantity })
        .where(eq(purchaseOrderLines.id, line.id));
      await db.insert(goodsReceiptLines).values({
        goodsReceiptId: grn.id,
        poLineId: line.id,
        productId: line.productId,
        quantityReceived: round4(remaining),
        unitPurchaseCost: line.unitCost,
        landedUnitCost: round4(num(line.unitCost) + freightPerUnit + customsPerUnit),
        inventoryTxId: inRes.transaction.id,
      });
    }

    await db.update(purchaseOrders).set({ status: 'RECEIVED' }).where(eq(purchaseOrders.id, po.id));
    res.json({ grn, status: 'RECEIVED' });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

// ======================== CRM, SALES & FINANCE ========================

app.get('/api/sales/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const custs = await db.select().from(customers).where(eq(customers.organizationId, orgId));
    const leads = await db.select().from(crmLeads).where(eq(crmLeads.organizationId, orgId)).orderBy(desc(crmLeads.id));
    const quotes = await db
      .select({
        id: quotations.id,
        quoteNumber: quotations.quoteNumber,
        customerName: customers.name,
        subtotal: quotations.subtotal,
        discountPct: quotations.discountPct,
        totalAmount: quotations.totalAmount,
        status: quotations.status,
        quoteDate: quotations.quoteDate,
      })
      .from(quotations)
      .innerJoin(customers, eq(quotations.customerId, customers.id))
      .where(eq(quotations.organizationId, orgId))
      .orderBy(desc(quotations.id));

    const orders = await db
      .select({
        id: salesOrders.id,
        orderNumber: salesOrders.orderNumber,
        customerName: customers.name,
        warehouseCode: warehouses.code,
        orderDate: salesOrders.orderDate,
        totalAmount: salesOrders.totalAmount,
        totalCogs: salesOrders.totalCogs,
        status: salesOrders.status,
      })
      .from(salesOrders)
      .innerJoin(customers, eq(salesOrders.customerId, customers.id))
      .innerJoin(warehouses, eq(salesOrders.warehouseId, warehouses.id))
      .where(eq(salesOrders.organizationId, orgId))
      .orderBy(desc(salesOrders.id));

    const invs = await db
      .select({
        id: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        customerName: customers.name,
        invoiceDate: invoices.invoiceDate,
        dueDate: invoices.dueDate,
        totalAmount: invoices.totalAmount,
        paidAmount: invoices.paidAmount,
        balanceDue: invoices.balanceDue,
        status: invoices.status,
      })
      .from(invoices)
      .innerJoin(customers, eq(invoices.customerId, customers.id))
      .where(eq(invoices.organizationId, orgId))
      .orderBy(desc(invoices.id));

    const retRows = await db
      .select({
        id: returns.id,
        returnNumber: returns.returnNumber,
        returnType: returns.returnType,
        skuCode: products.skuCode,
        warehouseCode: warehouses.code,
        quantity: returns.quantity,
        reason: returns.reason,
        status: returns.status,
        createdAt: returns.createdAt,
      })
      .from(returns)
      .innerJoin(products, eq(returns.productId, products.id))
      .innerJoin(warehouses, eq(returns.warehouseId, warehouses.id))
      .where(eq(returns.organizationId, orgId))
      .orderBy(desc(returns.id));

    res.json({ customers: custs, leads, quotations: quotes, salesOrders: orders, invoices: invs, returns: retRows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/sales/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      customerId: z.number().int().positive(),
      warehouseId: z.number().int().positive(),
      productId: z.number().int().positive(),
      quantity: z.number().positive(),
      unitPrice: z.number().positive(),
      reserveImmediately: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sales order payload.' });
      return;
    }
    const d = parsed.data;
    const orgId = req.userContext!.organizationId;
    const subtotal = d.quantity * d.unitPrice;
    const tax = subtotal * 0.05;
    const total = subtotal + tax;
    const orderNumber = `SO-${Date.now().toString(36).toUpperCase()}`;

    const [so] = await db
      .insert(salesOrders)
      .values({
        organizationId: orgId,
        orderNumber,
        customerId: d.customerId,
        warehouseId: d.warehouseId,
        subtotal: round2(subtotal),
        taxAmount: round2(tax),
        totalAmount: round2(total),
        status: d.reserveImmediately ? 'RESERVED' : 'CONFIRMED',
        createdBy: req.userContext!.id,
      })
      .returning();

    await db.insert(salesOrderLines).values({
      salesOrderId: so.id,
      productId: d.productId,
      quantity: round4(d.quantity),
      reservedQty: d.reserveImmediately ? round4(d.quantity) : '0',
      unitPrice: round4(d.unitPrice),
      lineTotal: round2(subtotal),
    });

    if (d.reserveImmediately) {
      try {
        await createReservation({
          organizationId: orgId,
          productId: d.productId,
          warehouseId: d.warehouseId,
          quantity: d.quantity,
          sourceDocType: 'SALES_ORDER',
          sourceDocId: String(so.id),
          referenceNumber: orderNumber,
          userId: req.userContext!.id,
          userEmail: req.userContext!.email,
        });
      } catch (resErr) {
        await db.delete(salesOrderLines).where(eq(salesOrderLines.salesOrderId, so.id));
        await db.delete(salesOrders).where(eq(salesOrders.id, so.id));
        throw resErr;
      }
    }

    res.status(201).json({ salesOrder: so });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/sales/orders/:id/dispatch', requireAuth, async (req: AuthRequest, res) => {
  try {
    const soId = Number(req.params.id);
    const [so] = await db.select().from(salesOrders).where(eq(salesOrders.id, soId)).limit(1);
    if (!so) {
      res.status(404).json({ error: 'Sales order not found.' });
      return;
    }
    if (so.status === 'DISPATCHED' || so.status === 'DELIVERED') {
      res.status(400).json({ error: 'Sales order already dispatched.' });
      return;
    }
    const lines = await db.select().from(salesOrderLines).where(eq(salesOrderLines.salesOrderId, so.id));
    let totalCogs = 0;

    for (const line of lines) {
      const rem = num(line.quantity) - num(line.dispatchedQty);
      if (rem <= 0) continue;
      const [activeRes] = await db
        .select()
        .from(inventoryReservations)
        .where(
          and(
            eq(inventoryReservations.sourceDocId, String(so.id)),
            eq(inventoryReservations.productId, line.productId),
            eq(inventoryReservations.status, 'ACTIVE'),
          ),
        )
        .limit(1);

      const outRes = await postOutward({
        organizationId: so.organizationId,
        productId: line.productId,
        warehouseId: so.warehouseId,
        movementType: 'SALES_DISPATCH',
        quantity: rem,
        sourceDocType: 'SO',
        sourceDocId: `${so.id}-${line.id}`,
        referenceNumber: so.orderNumber,
        idempotencyKey: `DISPATCH-${so.id}-${line.id}`,
        reservationId: activeRes?.id ?? null,
        userId: req.userContext!.id,
        userEmail: req.userContext!.email,
      });
      totalCogs += outRes.totalCogs;
      await db
        .update(salesOrderLines)
        .set({ dispatchedQty: line.quantity, lineCogs: round2(outRes.totalCogs) })
        .where(eq(salesOrderLines.id, line.id));
    }

    await db
      .update(salesOrders)
      .set({ status: 'DISPATCHED', totalCogs: round2(totalCogs) })
      .where(eq(salesOrders.id, so.id));

    await db.insert(invoices).values({
      organizationId: so.organizationId,
      invoiceNumber: `INV-${Date.now().toString(36).toUpperCase()}`,
      customerId: so.customerId,
      salesOrderId: so.id,
      dueDate: new Date(Date.now() + 30 * 86400000),
      totalAmount: so.totalAmount,
      paidAmount: '0.00',
      balanceDue: so.totalAmount,
      status: 'UNPAID',
    });

    res.json({ status: 'DISPATCHED', totalCogs });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/sales/invoices/:id/payment', requireAuth, async (req: AuthRequest, res) => {
  try {
    const invId = Number(req.params.id);
    const amount = Number(req.body?.amount ?? 0);
    if (amount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const [inv] = await db.select().from(invoices).where(eq(invoices.id, invId)).limit(1);
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const nextPaid = Math.min(num(inv.totalAmount), num(inv.paidAmount) + amount);
    const nextBal = Math.max(0, num(inv.totalAmount) - nextPaid);
    const nextStatus = nextBal <= 0.01 ? 'PAID' : 'PARTIAL';

    await db.insert(payments).values({
      organizationId: inv.organizationId,
      paymentNumber: `PAY-${Date.now().toString(36).toUpperCase()}`,
      invoiceId: inv.id,
      customerId: inv.customerId,
      amount: round2(amount),
      method: String(req.body?.method ?? 'BANK_TRANSFER'),
      reference: String(req.body?.reference ?? 'TT-MANUAL'),
      createdBy: req.userContext!.id,
    });

    const [updated] = await db
      .update(invoices)
      .set({ paidAmount: round2(nextPaid), balanceDue: round2(nextBal), status: nextStatus })
      .where(eq(invoices.id, inv.id))
      .returning();

    res.json({ invoice: updated });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

// ======================== LOGISTICS ========================

app.get('/api/logistics/shipments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const rows = await db
      .select()
      .from(shipments)
      .where(eq(shipments.organizationId, orgId))
      .orderBy(desc(shipments.id));
    const events = await db.select().from(shipmentEvents).orderBy(desc(shipmentEvents.eventDate));
    res.json({ shipments: rows.map((s) => ({ ...s, events: events.filter((e) => e.shipmentId === s.id) })) });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/logistics/shipments/:id/events', requireAuth, async (req: AuthRequest, res) => {
  try {
    const shipmentId = Number(req.params.id);
    const schema = z.object({
      location: z.string().min(2),
      status: z.enum(['PREPARING', 'IN_TRANSIT', 'CUSTOMS', 'DELAYED', 'DELIVERED']),
      description: z.string().min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid shipment update.' });
      return;
    }
    const [evt] = await db
      .insert(shipmentEvents)
      .values({
        shipmentId,
        ...parsed.data,
        updatedBy: req.userContext!.email,
      })
      .returning();
    await db
      .update(shipments)
      .set({
        status: parsed.data.status,
        ...(parsed.data.status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
      })
      .where(eq(shipments.id, shipmentId));
    res.status(201).json({ event: evt });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

// ======================== APPROVALS & AUDIT ========================

app.get('/api/approvals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(approvalRequests)
      .where(eq(approvalRequests.organizationId, req.userContext!.organizationId))
      .orderBy(desc(approvalRequests.requestedAt));
    res.json({ approvals: rows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/approvals/:id/decision', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const decision = String(req.body?.decision ?? '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
      return;
    }
    const [appr] = await db.select().from(approvalRequests).where(eq(approvalRequests.id, id)).limit(1);
    if (!appr) {
      res.status(404).json({ error: 'Approval request not found.' });
      return;
    }
    if (appr.status !== 'PENDING') {
      res.status(400).json({ error: `Already ${appr.status}.` });
      return;
    }

    await db
      .update(approvalRequests)
      .set({
        status: decision,
        reviewedBy: req.userContext!.id,
        reviewNote: String(req.body?.note ?? ''),
        reviewedAt: new Date(),
      })
      .where(eq(approvalRequests.id, id));

    // If approving a stock count adjustment, post real adjustment transaction to ledger!
    if (decision === 'APPROVED' && appr.entityType === 'stock_count') {
      const [cnt] = await db.select().from(stockCounts).where(eq(stockCounts.id, appr.entityId)).limit(1);
      if (cnt) {
        const lines = await db.select().from(stockCountLines).where(eq(stockCountLines.countId, cnt.id));
        for (const l of lines) {
          const variance = num(l.varianceQty);
          if (Math.abs(variance) < 1e-6) continue;
          if (variance > 0) {
            await postInward({
              organizationId: cnt.organizationId,
              productId: l.productId,
              warehouseId: cnt.warehouseId,
              movementType: 'ADJUSTMENT_IN',
              quantity: variance,
              unitPurchaseCost: num(l.unitCost),
              sourceDocType: 'COUNT',
              sourceDocId: String(cnt.id),
              referenceNumber: cnt.countNumber,
              idempotencyKey: `CNT-ADJ-${cnt.id}-${l.id}`,
              userId: req.userContext!.id,
              userEmail: req.userContext!.email,
              notes: `Approved cycle count adjustment (${cnt.countNumber})`,
            });
          } else {
            await postOutward({
              organizationId: cnt.organizationId,
              productId: l.productId,
              warehouseId: cnt.warehouseId,
              movementType: 'ADJUSTMENT_OUT',
              quantity: Math.abs(variance),
              sourceDocType: 'COUNT',
              sourceDocId: String(cnt.id),
              referenceNumber: cnt.countNumber,
              idempotencyKey: `CNT-ADJ-${cnt.id}-${l.id}`,
              userId: req.userContext!.id,
              userEmail: req.userContext!.email,
              notes: `Approved cycle count adjustment (${cnt.countNumber})`,
            });
          }
        }
        await db.update(stockCounts).set({ status: 'POSTED', approvedBy: req.userContext!.id, postedAt: new Date() }).where(eq(stockCounts.id, cnt.id));
      }
    }

    if (appr.entityType === 'quotation') {
      await db
        .update(quotations)
        .set({ status: decision })
        .where(eq(quotations.id, appr.entityId));
    }

    res.json({ status: decision });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.get('/api/audit-logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.organizationId, req.userContext!.organizationId))
      .orderBy(desc(auditLogs.id))
      .limit(100);
    res.json({ logs: rows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.organizationId, req.userContext!.organizationId))
      .orderBy(desc(notifications.id))
      .limit(30);
    res.json({ notifications: rows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, Number(req.params.id)));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

// ======================== DATA HUB (VALIDATE & IMPORT) ========================

app.get('/api/data-hub/imports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(dataImports)
      .where(eq(dataImports.organizationId, req.userContext!.organizationId))
      .orderBy(desc(dataImports.id));
    res.json({ imports: rows });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/data-hub/validate-opening-stock', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const rows: Array<Record<string, unknown>> = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const fileName = String(req.body?.fileName ?? 'upload.csv');

    const prodList = await db.select().from(products).where(eq(products.organizationId, orgId));
    const whList = await db.select().from(warehouses).where(eq(warehouses.organizationId, orgId));
    const skuSet = new Set(prodList.map((p) => p.skuCode.toUpperCase()));
    const whSet = new Set(whList.map((w) => w.code.toUpperCase()));
    const seenKeys = new Set<string>();

    const errors: Array<{ row: number; field: string; message: string }> = [];
    const validRows: Array<{ skuCode: string; warehouseCode: string; quantity: number; unitCost: number; referenceNumber: string }> = [];

    rows.forEach((raw, idx) => {
      const rowNum = idx + 1;
      const sku = String(raw['skuCode'] ?? raw['SKU'] ?? raw['sku'] ?? '').trim().toUpperCase();
      const wh = String(raw['warehouseCode'] ?? raw['Warehouse'] ?? raw['warehouse'] ?? '').trim().toUpperCase();
      const qty = Number(raw['quantity'] ?? raw['Quantity'] ?? raw['qty']);
      const cost = Number(raw['unitCost'] ?? raw['UnitCost'] ?? raw['cost']);
      const ref = String(raw['referenceNumber'] ?? raw['Reference'] ?? `IMP-OPN-${rowNum}`).trim();

      const rowErrors: Array<{ row: number; field: string; message: string }> = [];
      if (!sku || !skuSet.has(sku)) {
        rowErrors.push({ row: rowNum, field: 'skuCode', message: `Unknown SKU '${sku || '(blank)'}'` });
      }
      if (!wh || !whSet.has(wh)) {
        rowErrors.push({ row: rowNum, field: 'warehouseCode', message: `Missing or invalid warehouse '${wh || '(blank)'}'` });
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        rowErrors.push({ row: rowNum, field: 'quantity', message: `Quantity must be a positive number (got '${raw['quantity']}')` });
      }
      if (!Number.isFinite(cost) || cost < 0) {
        rowErrors.push({ row: rowNum, field: 'unitCost', message: `Unit cost must be non-negative (got '${raw['unitCost']}')` });
      }
      const dupKey = `${sku}::${wh}`;
      if (sku && wh && seenKeys.has(dupKey)) {
        rowErrors.push({ row: rowNum, field: 'skuCode', message: `Duplicate SKU/Warehouse combination '${dupKey}' in upload` });
      }
      seenKeys.add(dupKey);

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
      } else {
        validRows.push({ skuCode: sku, warehouseCode: wh, quantity: qty, unitCost: cost, referenceNumber: ref });
      }
    });

    const [imp] = await db
      .insert(dataImports)
      .values({
        organizationId: orgId,
        importNumber: `IMP-${Date.now().toString(36).toUpperCase()}`,
        importType: 'OPENING_STOCK',
        fileName,
        totalRows: rows.length,
        validRows: validRows.length,
        errorRows: errors.length,
        postedRows: 0,
        status: 'VALIDATED',
        errorReportJson: errors,
        summaryJson: { validPreview: validRows.slice(0, 50) },
        userId: req.userContext!.id,
      })
      .returning();

    res.json({ importRecord: imp, validRows, errors });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/data-hub/commit-opening-stock', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const importId = Number(req.body?.importId);
    const rows: Array<{ skuCode: string; warehouseCode: string; quantity: number; unitCost: number; referenceNumber: string }> =
      Array.isArray(req.body?.validRows) ? req.body.validRows : [];

    const prodList = await db.select().from(products).where(eq(products.organizationId, orgId));
    const whList = await db.select().from(warehouses).where(eq(warehouses.organizationId, orgId));
    const prodMap = new Map(prodList.map((p) => [p.skuCode.toUpperCase(), p.id]));
    const whMap = new Map(whList.map((w) => [w.code.toUpperCase(), w.id]));

    let postedCount = 0;
    for (const r of rows) {
      const productId = prodMap.get(r.skuCode.toUpperCase());
      const warehouseId = whMap.get(r.warehouseCode.toUpperCase());
      if (!productId || !warehouseId) continue;

      await postInward({
        organizationId: orgId,
        productId,
        warehouseId,
        movementType: 'OPENING_STOCK',
        quantity: r.quantity,
        unitPurchaseCost: r.unitCost,
        sourceDocType: 'OPENING_IMPORT',
        sourceDocId: String(importId),
        referenceNumber: r.referenceNumber,
        idempotencyKey: `IMP-${importId}-${r.skuCode}-${r.warehouseCode}`,
        userId: req.userContext!.id,
        userEmail: req.userContext!.email,
        notes: `Validated opening stock import #${importId}`,
      });
      postedCount++;
    }

    if (importId) {
      await db
        .update(dataImports)
        .set({ status: 'POSTED', postedRows: postedCount })
        .where(eq(dataImports.id, importId));
    }

    res.json({ postedRows: postedCount });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

// ======================== AI & FORECASTING ========================

app.get('/api/ai/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const fcRows = await db
      .select({
        id: forecasts.id,
        skuCode: products.skuCode,
        productName: products.name,
        forecastPeriod: forecasts.forecastPeriod,
        predictedQty: forecasts.predictedQty,
        lowerBound: forecasts.lowerBound,
        upperBound: forecasts.upperBound,
        actualQty: forecasts.actualQty,
        mapePct: forecasts.mapePct,
        modelName: forecasts.modelName,
        modelVersion: forecasts.modelVersion,
        rationale: forecasts.rationale,
        generatedAt: forecasts.generatedAt,
      })
      .from(forecasts)
      .innerJoin(products, eq(forecasts.productId, products.id))
      .where(eq(forecasts.organizationId, orgId))
      .orderBy(asc(forecasts.forecastPeriod));

    const recs = await db
      .select()
      .from(aiRecommendations)
      .where(eq(aiRecommendations.organizationId, orgId))
      .orderBy(desc(aiRecommendations.id));

    res.json({ forecasts: fcRows, recommendations: recs });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.post('/api/ai/recommendations/:id/decision', requireAuth, async (req: AuthRequest, res) => {
  try {
    const status = String(req.body?.decision ?? '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(status)) {
      res.status(400).json({ error: 'Invalid decision.' });
      return;
    }
    const [updated] = await db
      .update(aiRecommendations)
      .set({ status, reviewedBy: req.userContext!.id, reviewedAt: new Date() })
      .where(eq(aiRecommendations.id, Number(req.params.id)))
      .returning();
    res.json({ recommendation: updated });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/ai/ask', requireAuth, async (req: AuthRequest, res) => {
  try {
    const question = String(req.body?.question ?? '').trim();
    if (!question) {
      res.status(400).json({ error: 'Please enter a business question.' });
      return;
    }
    const orgId = req.userContext!.organizationId;
    const bal = await db
      .select({
        sku: products.skuCode,
        name: products.name,
        abc: products.abcClass,
        xyz: products.xyzClass,
        fsn: products.fsnClass,
        wh: warehouses.code,
        available: stockBalances.availableQty,
        reserved: stockBalances.reservedQty,
        valueAed: stockBalances.totalValuation,
        rop: products.reorderLevel,
      })
      .from(stockBalances)
      .innerJoin(products, eq(stockBalances.productId, products.id))
      .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
      .where(eq(stockBalances.organizationId, orgId));

    const openPos = await db.select({ po: purchaseOrders.poNumber, status: purchaseOrders.status, total: purchaseOrders.totalAmount }).from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId));
    const ar = await db.select({ inv: invoices.invoiceNumber, status: invoices.status, balance: invoices.balanceDue }).from(invoices).where(eq(invoices.organizationId, orgId));

    const answer = await generateBusinessInsight(
      question,
      JSON.stringify({ stockSummary: bal, purchaseOrders: openPos, receivables: ar }),
    );
    res.json({ answer });
  } catch (err) {
    console.error('Gemini advisor error:', err);
    res.status(502).json({ error: errMsg(err) });
  }
});

app.post('/api/ai/video-script', requireAuth, async (req: AuthRequest, res) => {
  try {
    const prompt = String(req.body?.prompt ?? '').trim();
    const orgId = req.userContext!.organizationId;
    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    const script = await generatePromoVideoScript(
      prompt,
      org?.name ?? 'NEXORA Enterprise',
      org?.industry ?? 'automotive_parts',
    );
    res.json({ script });
  } catch (err) {
    console.error('Gemini video script error:', err);
    res.status(502).json({ error: errMsg(err) });
  }
});

app.post('/api/ai/video-voiceover', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      text: z.string().min(2).max(4000),
      voice: z.enum(ALLOWED_TTS_VOICES).default('Zephyr'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid voiceover text or voice selection.' });
      return;
    }
    const audio = await generatePromoVoiceover(parsed.data.text, parsed.data.voice as TtsVoice);
    res.json({ audioBase64: audio.data, mimeType: audio.mimeType });
  } catch (err) {
    const msg = errMsg(err);
    const isRateLimit = msg.includes('429') || msg.toLowerCase().includes('rate limit');
    console.error('Gemini voiceover error:', msg);
    res.status(isRateLimit ? 429 : 502).json({
      error: isRateLimit
        ? 'Voiceover service is temporarily busy (Free Tier limit: 3 requests/min). Please wait ~35 seconds and try again.'
        : msg,
    });
  }
});

// ======================== ADMIN & SETTINGS ========================

app.get('/api/admin/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    const roleList = await db.select().from(roles);
    const userList = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        roleName: roles.name,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id));
    res.json({ organization: org, roles: roleList, users: userList });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

app.patch('/api/admin/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orgId = req.userContext!.organizationId;
    const schema = z.object({
      name: z.string().min(2).optional(),
      industry: z.enum(['automotive_parts', 'wholesale', 'fmcg', 'retail', 'manufacturing', 'general_trading']).optional(),
      baseCurrency: z.string().min(3).max(5).optional(),
      costingMethod: z.enum(['FIFO', 'WEIGHTED_AVERAGE']).optional(),
      allowNegativeStock: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }
    const [updated] = await db
      .update(organizations)
      .set(parsed.data)
      .where(eq(organizations.id, orgId))
      .returning();
    res.json({ organization: updated });
  } catch (err) {
    res.status(400).json({ error: errMsg(err) });
  }
});

app.post('/api/admin/seed-big-data', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await seedBigDemoData(req.userContext!.organizationId, req.userContext!.id);
    res.json(result);
  } catch (err) {
    console.error('Big demo seed error:', err);
    res.status(500).json({ error: errMsg(err) });
  }
});

// Mount Vite in dev, static dist/ in production (or compiled server.js)
const isProd = process.env.NODE_ENV === 'production' || __filename.endsWith('.js');
async function startServer() {
  // Explicit JSON 404 for unmatched API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`NEXORA server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEXORA server:', err);
  process.exit(1);
});
