import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiRecommendations,
  approvalRequests,
  branches,
  crmLeads,
  customers,
  forecasts,
  goodsReceiptLines,
  goodsReceipts,
  invoices,
  notifications,
  organizations,
  payments,
  pickingTasks,
  productCategories,
  productSuppliers,
  products,
  purchaseOrderLines,
  purchaseOrders,
  purchaseRequisitions,
  qualityInspections,
  quotations,
  quotationLines,
  rfqs,
  salesOrderLines,
  salesOrders,
  shipmentEvents,
  shipments,
  stockCounts,
  stockCountLines,
  supplierInvoices,
  supplierQuotations,
  suppliers,
  warehouseLocations,
  warehouses,
} from '../db/schema.ts';
import { createReservation, postInward, postOutward, transferStock } from './inventoryEngine.ts';

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 86400 * 1000);
}

function daysFromNow(n: number): Date {
  return new Date(Date.now() + n * 86400 * 1000);
}

let activeSeedPromise: Promise<{ seeded: boolean; message: string }> | null = null;

export async function ensureDemoDataSeeded(organizationId: number, userId?: number | null) {
  if (activeSeedPromise) {
    return activeSeedPromise;
  }
  activeSeedPromise = runSeedInternal(organizationId, userId).finally(() => {
    activeSeedPromise = null;
  });
  return activeSeedPromise;
}

async function runSeedInternal(organizationId: number, userId?: number | null) {
  const existingProducts = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.organizationId, organizationId))
    .limit(1);

  if (existingProducts.length > 0) {
    return { seeded: false, message: 'Workspace already contains master data.' };
  }

  // 1. Branches
  const [brDxb, brAuh, brShj] = await db
    .insert(branches)
    .values([
      { organizationId, code: 'DXB-HQ', name: 'Dubai Headquarters', city: 'Dubai', country: 'UAE' },
      { organizationId, code: 'AUH-IND', name: 'Abu Dhabi Industrial', city: 'Abu Dhabi', country: 'UAE' },
      { organizationId, code: 'SHJ-AM', name: 'Sharjah Auto Mall', city: 'Sharjah', country: 'UAE' },
    ])
    .returning();

  // 2. Warehouses
  const [whDxb, whAuh, whShj] = await db
    .insert(warehouses)
    .values([
      {
        organizationId,
        branchId: brDxb.id,
        code: 'WH-DXB',
        name: 'Jebel Ali Main Hub',
        city: 'Dubai',
        address: 'Plot S204, Jebel Ali Free Zone South',
        capacityUnits: 80000,
        costingMethod: 'FIFO',
        isDemo: true,
      },
      {
        organizationId,
        branchId: brAuh.id,
        code: 'WH-AUH',
        name: 'Mussafah Regional Depot',
        city: 'Abu Dhabi',
        address: 'Sector M-14, Mussafah Industrial',
        capacityUnits: 35000,
        costingMethod: 'FIFO',
        isDemo: true,
      },
      {
        organizationId,
        branchId: brShj.id,
        code: 'WH-SHJ',
        name: 'Sharjah Express Store',
        city: 'Sharjah',
        address: 'Industrial Area 6, Street 18',
        capacityUnits: 20000,
        costingMethod: 'FIFO',
        isDemo: true,
      },
    ])
    .returning();

  // 3. Locations / Bins
  await db.insert(warehouseLocations).values([
    { warehouseId: whDxb.id, zone: 'A', rack: 'R1', shelf: 'S1', binCode: 'A-R1-S1-01', locationType: 'PICKING' },
    { warehouseId: whDxb.id, zone: 'A', rack: 'R1', shelf: 'S2', binCode: 'A-R1-S2-02', locationType: 'STORAGE' },
    { warehouseId: whDxb.id, zone: 'B', rack: 'R2', shelf: 'S1', binCode: 'B-R2-S1-01', locationType: 'STORAGE' },
    { warehouseId: whDxb.id, zone: 'C', rack: 'R1', shelf: 'S1', binCode: 'C-R1-S1-01', locationType: 'RECEIVING' },
    { warehouseId: whDxb.id, zone: 'Q', rack: 'R1', shelf: 'S1', binCode: 'Q-HOLD-01', locationType: 'QUARANTINE' },
    { warehouseId: whAuh.id, zone: 'A', rack: 'R1', shelf: 'S1', binCode: 'M-A1-01', locationType: 'PICKING' },
    { warehouseId: whAuh.id, zone: 'B', rack: 'R2', shelf: 'S1', binCode: 'M-B2-01', locationType: 'STORAGE' },
    { warehouseId: whShj.id, zone: 'A', rack: 'R1', shelf: 'S1', binCode: 'S-A1-01', locationType: 'PICKING' },
  ]);

  // 4. Categories
  const [catBrakes, catFilter, catEngine, catSusp, catElec, catCool] = await db
    .insert(productCategories)
    .values([
      { organizationId, code: 'BRK', name: 'Braking Systems', description: 'Rotors, ceramic pads, calipers, sensors' },
      { organizationId, code: 'FLT', name: 'Filtration', description: 'Oil, air, fuel, and cabin filters' },
      { organizationId, code: 'ENG', name: 'Engine & Timing', description: 'Timing kits, water pumps, ignition, injectors' },
      { organizationId, code: 'SUS', name: 'Suspension & Steering', description: 'Shocks, control arms, bushings, bearings' },
      { organizationId, code: 'ELC', name: 'Electrical & Lighting', description: 'Alternators, starters, headlights, coils' },
      { organizationId, code: 'COL', name: 'Cooling & HVAC', description: 'Radiators, thermostats, compressors' },
    ])
    .returning();

  // 5. Suppliers
  const [supBosch, supBrembo, supDenso, supMahle, supMonroe] = await db
    .insert(suppliers)
    .values([
      { organizationId, code: 'SUP-BOSCH', name: 'Bosch Automotive Middle East', country: 'Germany', contactName: 'Markus Weber', email: 'orders@bosch-me.example', phone: '+971 4 881 2210', paymentTermsDays: 45, leadTimeDays: 18, onTimeDeliveryPct: '96.50', qualityPct: '99.20', isDemo: true },
      { organizationId, code: 'SUP-BREMB', name: 'Brembo SpA Distribution', country: 'Italy', contactName: 'Elena Conti', email: 'export@brembo-dist.example', phone: '+39 035 605 111', paymentTermsDays: 30, leadTimeDays: 24, onTimeDeliveryPct: '91.40', qualityPct: '99.60', isDemo: true },
      { organizationId, code: 'SUP-DENSO', name: 'Denso Asia-Pacific Trading', country: 'Japan', contactName: 'Kenji Sato', email: 'supply@denso-ap.example', phone: '+81 566 25 5511', paymentTermsDays: 60, leadTimeDays: 28, onTimeDeliveryPct: '94.20', qualityPct: '98.90', isDemo: true },
      { organizationId, code: 'SUP-MAHLE', name: 'Mahle Aftermarket GmbH', country: 'Germany', contactName: 'Katrin Hoffmann', email: 'logistics@mahle-am.example', phone: '+49 711 501 0', paymentTermsDays: 45, leadTimeDays: 16, onTimeDeliveryPct: '88.10', qualityPct: '97.40', isDemo: true },
      { organizationId, code: 'SUP-MONRO', name: 'Monroe Tenneco Europe', country: 'Belgium', contactName: 'Pieter Janssen', email: 'orders@tenneco-eu.example', phone: '+32 2 706 9000', paymentTermsDays: 30, leadTimeDays: 21, onTimeDeliveryPct: '83.50', qualityPct: '95.80', isDemo: true },
    ])
    .returning();

  // 6. Customers
  const [custFuttaim, custEmirates, custApex, custMajid, custGulf] = await db
    .insert(customers)
    .values([
      { organizationId, branchId: brDxb.id, code: 'CUS-1001', name: 'Al-Futtaim Service Network', segment: 'Dealer', contactName: 'Tariq Al-Mansoori', email: 'procurement@alfuttaim-svc.example', phone: '+971 4 210 8800', city: 'Dubai', creditLimit: '450000.00', paymentTermsDays: 45, isDemo: true },
      { organizationId, branchId: brDxb.id, code: 'CUS-1002', name: 'Emirates Fleet Leasing LLC', segment: 'Fleet', contactName: 'Rami Haddad', email: 'parts@emiratesfleet.example', phone: '+971 4 334 9910', city: 'Dubai', creditLimit: '280000.00', paymentTermsDays: 30, isDemo: true },
      { organizationId, branchId: brAuh.id, code: 'CUS-1003', name: 'Apex German Motors', segment: 'Workshop', contactName: 'Faisal Al-Suwaidi', email: 'stores@apexgerman.example', phone: '+971 2 554 1020', city: 'Abu Dhabi', creditLimit: '120000.00', paymentTermsDays: 30, isDemo: true },
      { organizationId, branchId: brShj.id, code: 'CUS-1004', name: 'Al-Majid FastFit Group', segment: 'Wholesale', contactName: 'Nadia Karim', email: 'buyers@almajid-ff.example', phone: '+971 6 533 4422', city: 'Sharjah', creditLimit: '180000.00', paymentTermsDays: 30, isDemo: true },
      { organizationId, branchId: brAuh.id, code: 'CUS-1005', name: 'Gulf Commercial Transport', segment: 'Fleet', contactName: 'Omar Al-Dhaheri', email: 'maint@gulftransport.example', phone: '+971 2 671 8840', city: 'Abu Dhabi', creditLimit: '200000.00', paymentTermsDays: 45, isDemo: true },
    ])
    .returning();

  // 7. Products (12 high-detail automotive SKUs)
  const productSeed = [
    { skuCode: 'BRK-ROT-LC200', partNumber: '09.C114.11', oemPartNumber: '43512-60191', name: 'Front Ventilated Brake Rotor — Land Cruiser', brand: 'Brembo', categoryId: catBrakes.id, vehicleMake: 'Toyota', vehicleModel: 'Land Cruiser LC200/300', modelYear: '2016–2025', engineCompatibility: '4.6L / 5.7L V8 / 3.5L TT', purchasePrice: '215.00', landedCost: '238.50', standardCost: '235.00', sellingPrice: '345.00', minSellingPrice: '295.00', reorderLevel: '60', safetyStock: '25', maxStock: '280', moq: '40', leadTimeDays: 24, avgDailyDemand: '3.8', demandCv: '0.18', abcClass: 'A', xyzClass: 'X', fsnClass: 'F', supId: supBrembo.id },
    { skuCode: 'BRK-PAD-PATRL', partNumber: 'P56091N', oemPartNumber: 'D1060-1LB0A', name: 'Ceramic Front Brake Pad Set — Patrol Y62', brand: 'Brembo', categoryId: catBrakes.id, vehicleMake: 'Nissan', vehicleModel: 'Patrol Y62', modelYear: '2014–2025', engineCompatibility: '5.6L V8', purchasePrice: '118.00', landedCost: '129.00', standardCost: '128.00', sellingPrice: '210.00', minSellingPrice: '175.00', reorderLevel: '85', safetyStock: '35', maxStock: '360', moq: '50', leadTimeDays: 24, avgDailyDemand: '5.2', demandCv: '0.14', abcClass: 'A', xyzClass: 'X', fsnClass: 'F', supId: supBrembo.id },
    { skuCode: 'FLT-OIL-TOY01', partNumber: 'OX-414D', oemPartNumber: '04152-YZZA1', name: 'Synthetic Cartridge Oil Filter — Toyota/Lexus', brand: 'Mahle', categoryId: catFilter.id, vehicleMake: 'Toyota', vehicleModel: 'Camry / RAV4 / Prado', modelYear: '2015–2025', engineCompatibility: '2.5L / 3.5L / 4.0L', purchasePrice: '14.50', landedCost: '16.20', standardCost: '16.00', sellingPrice: '32.00', minSellingPrice: '25.00', reorderLevel: '250', safetyStock: '120', maxStock: '1200', moq: '200', leadTimeDays: 16, avgDailyDemand: '18.5', demandCv: '0.12', abcClass: 'A', xyzClass: 'X', fsnClass: 'F', supId: supMahle.id },
    { skuCode: 'FLT-AIR-MBGLC', partNumber: 'LX-3842', oemPartNumber: 'A2740940104', name: 'Engine Air Filter Element — Mercedes GLC', brand: 'Mahle', categoryId: catFilter.id, vehicleMake: 'Mercedes-Benz', vehicleModel: 'GLC / C-Class W205', modelYear: '2016–2023', engineCompatibility: '2.0L Turbo M274', purchasePrice: '42.00', landedCost: '47.50', standardCost: '46.00', sellingPrice: '89.00', minSellingPrice: '72.00', reorderLevel: '55', safetyStock: '20', maxStock: '200', moq: '30', leadTimeDays: 16, avgDailyDemand: '2.1', demandCv: '0.32', abcClass: 'B', xyzClass: 'Y', fsnClass: 'F', supId: supMahle.id },
    { skuCode: 'ENG-SPK-IRID6', partNumber: 'IKH20TT', oemPartNumber: '90919-01275', name: 'Iridium TT Spark Plug (Box of 4)', brand: 'Denso', categoryId: catEngine.id, vehicleMake: 'Universal Japanese', vehicleModel: 'Multi-Model', modelYear: '2012–2025', engineCompatibility: 'Gasoline I4 / V6 / V8', purchasePrice: '64.00', landedCost: '70.00', standardCost: '69.00', sellingPrice: '125.00', minSellingPrice: '105.00', reorderLevel: '100', safetyStock: '40', maxStock: '450', moq: '60', leadTimeDays: 28, avgDailyDemand: '4.4', demandCv: '0.21', abcClass: 'A', xyzClass: 'X', fsnClass: 'F', supId: supDenso.id },
    { skuCode: 'ENG-WTP-BMWX5', partNumber: '0392023004', oemPartNumber: '11517586925', name: 'Electric Coolant Water Pump — BMW X5/X6', brand: 'Bosch', categoryId: catEngine.id, vehicleMake: 'BMW', vehicleModel: 'X5 F15 / 535i', modelYear: '2014–2019', engineCompatibility: '3.0L N55', purchasePrice: '790.00', landedCost: '865.00', standardCost: '860.00', sellingPrice: '1320.00', minSellingPrice: '1140.00', reorderLevel: '18', safetyStock: '8', maxStock: '60', moq: '10', leadTimeDays: 18, avgDailyDemand: '0.6', demandCv: '0.48', abcClass: 'A', xyzClass: 'Y', fsnClass: 'S', supId: supBosch.id },
    { skuCode: 'ELC-ALT-F150', partNumber: 'AL0899X', oemPartNumber: 'FL3Z-10346-B', name: 'Heavy-Duty 200A Alternator — Ford F-150', brand: 'Bosch', categoryId: catElec.id, vehicleMake: 'Ford', vehicleModel: 'F-150 / Expedition', modelYear: '2015–2022', engineCompatibility: '3.5L EcoBoost / 5.0L', purchasePrice: '610.00', landedCost: '672.00', standardCost: '670.00', sellingPrice: '1040.00', minSellingPrice: '890.00', reorderLevel: '14', safetyStock: '6', maxStock: '45', moq: '8', leadTimeDays: 18, avgDailyDemand: '0.4', demandCv: '0.62', abcClass: 'B', xyzClass: 'Z', fsnClass: 'S', supId: supBosch.id },
    { skuCode: 'SUS-SHK-PRADO', partNumber: '911548MM', oemPartNumber: '48510-69415', name: 'Reflex Gas Shock Absorber — Prado 150', brand: 'Monroe', categoryId: catSusp.id, vehicleMake: 'Toyota', vehicleModel: 'Land Cruiser Prado 150', modelYear: '2010–2023', engineCompatibility: '2.7L / 4.0L', purchasePrice: '148.00', landedCost: '166.00', standardCost: '165.00', sellingPrice: '275.00', minSellingPrice: '235.00', reorderLevel: '40', safetyStock: '18', maxStock: '150', moq: '24', leadTimeDays: 21, avgDailyDemand: '1.9', demandCv: '0.35', abcClass: 'B', xyzClass: 'Y', fsnClass: 'F', supId: supMonroe.id },
    { skuCode: 'COL-RAD-PATRL', partNumber: '422136-1020', oemPartNumber: '21460-1LB0A', name: 'All-Aluminum Performance Radiator — Patrol Y62', brand: 'Denso', categoryId: catCool.id, vehicleMake: 'Nissan', vehicleModel: 'Patrol Y62 / Armada', modelYear: '2010–2024', engineCompatibility: '5.6L V8', purchasePrice: '480.00', landedCost: '545.00', standardCost: '540.00', sellingPrice: '860.00', minSellingPrice: '740.00', reorderLevel: '16', safetyStock: '7', maxStock: '55', moq: '10', leadTimeDays: 28, avgDailyDemand: '0.8', demandCv: '0.41', abcClass: 'B', xyzClass: 'Y', fsnClass: 'S', supId: supDenso.id },
    { skuCode: 'ENG-INJ-DIESL', partNumber: '0445110520', oemPartNumber: '23670-0E010', name: 'Common Rail Diesel Injector — Hilux/Fortuner', brand: 'Bosch', categoryId: catEngine.id, vehicleMake: 'Toyota', vehicleModel: 'Hilux / Fortuner 1GD-FTV', modelYear: '2016–2024', engineCompatibility: '2.8L Diesel', purchasePrice: '820.00', landedCost: '890.00', standardCost: '885.00', sellingPrice: '1390.00', minSellingPrice: '1210.00', reorderLevel: '20', safetyStock: '8', maxStock: '70', moq: '12', leadTimeDays: 18, avgDailyDemand: '1.1', demandCv: '0.39', abcClass: 'A', xyzClass: 'Y', fsnClass: 'F', supId: supBosch.id },
    { skuCode: 'SUS-ARM-AUDI', partNumber: 'LMI-39218', oemPartNumber: '4M0407151G', name: 'Lower Control Arm Assembly — Audi Q7/Q8', brand: 'Monroe', categoryId: catSusp.id, vehicleMake: 'Audi', vehicleModel: 'Q7 4M / Q8', modelYear: '2016–2023', engineCompatibility: '3.0L TFSI', purchasePrice: '310.00', landedCost: '342.00', standardCost: '340.00', sellingPrice: '540.00', minSellingPrice: '465.00', reorderLevel: '10', safetyStock: '4', maxStock: '36', moq: '6', leadTimeDays: 21, avgDailyDemand: '0.08', demandCv: '1.15', abcClass: 'C', xyzClass: 'Z', fsnClass: 'N', supId: supMonroe.id },
    { skuCode: 'FLT-CAB-CARBN', partNumber: 'LAK-1168', oemPartNumber: '87139-58010', name: 'Activated Carbon Cabin Filter — GCC Dust Spec', brand: 'Mahle', categoryId: catFilter.id, vehicleMake: 'Toyota / Lexus', vehicleModel: 'Camry / ES / LC', modelYear: '2018–2025', engineCompatibility: 'All GCC Spec', purchasePrice: '28.00', landedCost: '31.50', standardCost: '31.00', sellingPrice: '65.00', minSellingPrice: '52.00', reorderLevel: '120', safetyStock: '50', maxStock: '500', moq: '100', leadTimeDays: 16, avgDailyDemand: '7.5', demandCv: '0.24', abcClass: 'C', xyzClass: 'X', fsnClass: 'F', supId: supMahle.id },
  ];

  const insertedProducts: Array<typeof products.$inferSelect> = [];
  for (const p of productSeed) {
    const { supId, ...prodVals } = p;
    const [prod] = await db
      .insert(products)
      .values({ organizationId, ...prodVals, isDemo: true })
      .returning();
    insertedProducts.push(prod);

    await db.insert(productSuppliers).values({
      productId: prod.id,
      supplierId: supId,
      supplierSku: prod.partNumber,
      unitCost: prod.purchasePrice,
      leadTimeDays: prod.leadTimeDays,
      moq: prod.moq,
      isPreferred: true,
    });
  }

  const bySku = (code: string) => insertedProducts.find((p) => p.skuCode === code)!;

  // 8. Authentic Multi-Layer FIFO Inventory History across Ageing Buckets (0–30, 31–60, 61–90, 91–180, 181–365, >365d)
  const openingPlan: Array<{
    sku: string;
    wh: typeof whDxb;
    qty: number;
    cost: number;
    freight: number;
    customs: number;
    daysAgo: number;
    ref: string;
    type: 'OPENING_STOCK' | 'GRN';
  }> = [
    // Land Cruiser Rotor — 2 layers to showcase live FIFO!
    { sku: 'BRK-ROT-LC200', wh: whDxb, qty: 80, cost: 205, freight: 14, customs: 10, daysAgo: 78, ref: 'OPN-2026-001', type: 'OPENING_STOCK' },
    { sku: 'BRK-ROT-LC200', wh: whDxb, qty: 90, cost: 218, freight: 15, customs: 11, daysAgo: 18, ref: 'GRN-2026-104', type: 'GRN' },
    { sku: 'BRK-PAD-PATRL', wh: whDxb, qty: 140, cost: 114, freight: 7, customs: 5, daysAgo: 52, ref: 'OPN-2026-002', type: 'OPENING_STOCK' },
    { sku: 'BRK-PAD-PATRL', wh: whDxb, qty: 110, cost: 121, freight: 8, customs: 6, daysAgo: 11, ref: 'GRN-2026-109', type: 'GRN' },
    { sku: 'FLT-OIL-TOY01', wh: whDxb, qty: 650, cost: 14.0, freight: 1.0, customs: 0.7, daysAgo: 38, ref: 'OPN-2026-003', type: 'OPENING_STOCK' },
    { sku: 'FLT-OIL-TOY01', wh: whDxb, qty: 420, cost: 14.8, freight: 1.1, customs: 0.75, daysAgo: 9, ref: 'GRN-2026-112', type: 'GRN' },
    { sku: 'FLT-AIR-MBGLC', wh: whDxb, qty: 48, cost: 42, freight: 3.5, customs: 2.0, daysAgo: 64, ref: 'OPN-2026-004', type: 'OPENING_STOCK' },
    { sku: 'ENG-SPK-IRID6', wh: whDxb, qty: 240, cost: 63, freight: 3.5, customs: 2.8, daysAgo: 44, ref: 'OPN-2026-005', type: 'OPENING_STOCK' },
    { sku: 'ENG-WTP-BMWX5', wh: whDxb, qty: 26, cost: 790, freight: 42, customs: 33, daysAgo: 125, ref: 'OPN-2026-006', type: 'OPENING_STOCK' },
    { sku: 'ELC-ALT-F150', wh: whDxb, qty: 19, cost: 610, freight: 36, customs: 26, daysAgo: 215, ref: 'OPN-2026-007', type: 'OPENING_STOCK' },
    { sku: 'SUS-SHK-PRADO', wh: whDxb, qty: 84, cost: 148, freight: 10, customs: 8, daysAgo: 33, ref: 'OPN-2026-008', type: 'OPENING_STOCK' },
    { sku: 'COL-RAD-PATRL', wh: whDxb, qty: 12, cost: 480, freight: 38, customs: 27, daysAgo: 95, ref: 'OPN-2026-009', type: 'OPENING_STOCK' }, // Low stock -> reorder alert!
    { sku: 'ENG-INJ-DIESL', wh: whDxb, qty: 15, cost: 820, freight: 42, customs: 28, daysAgo: 22, ref: 'GRN-2026-102', type: 'GRN' }, // Low stock -> reorder alert!
    { sku: 'SUS-ARM-AUDI', wh: whDxb, qty: 22, cost: 310, freight: 18, customs: 14, daysAgo: 410, ref: 'OPN-2025-088', type: 'OPENING_STOCK' }, // >365 days dead stock!
    { sku: 'FLT-CAB-CARBN', wh: whDxb, qty: 320, cost: 28, freight: 2, customs: 1.5, daysAgo: 27, ref: 'GRN-2026-101', type: 'GRN' },
  ];

  for (const row of openingPlan) {
    await postInward({
      organizationId,
      productId: bySku(row.sku).id,
      warehouseId: row.wh.id,
      movementType: row.type,
      quantity: row.qty,
      unitPurchaseCost: row.cost,
      freightCostPerUnit: row.freight,
      customsCostPerUnit: row.customs,
      sourceDocType: row.type === 'OPENING_STOCK' ? 'OPENING' : 'GRN',
      referenceNumber: row.ref,
      transactionDate: daysAgo(row.daysAgo),
      userId,
      isDemo: true,
      notes: 'Historical baseline seed transaction',
    });
  }

  // Linked Warehouse Transfers WH-DXB -> WH-AUH & WH-SHJ
  await transferStock({
    organizationId,
    productId: bySku('BRK-ROT-LC200').id,
    sourceWarehouseId: whDxb.id,
    destWarehouseId: whAuh.id,
    quantity: 35,
    referenceNumber: 'TRF-2026-014',
    notes: 'Monthly replenishment to Mussafah Depot',
    userId,
    isDemo: true,
  });
  await transferStock({
    organizationId,
    productId: bySku('BRK-PAD-PATRL').id,
    sourceWarehouseId: whDxb.id,
    destWarehouseId: whAuh.id,
    quantity: 45,
    referenceNumber: 'TRF-2026-015',
    notes: 'Regional balance transfer',
    userId,
    isDemo: true,
  });
  await transferStock({
    organizationId,
    productId: bySku('FLT-OIL-TOY01').id,
    sourceWarehouseId: whDxb.id,
    destWarehouseId: whShj.id,
    quantity: 180,
    referenceNumber: 'TRF-2026-016',
    notes: 'Fast-mover stock for Sharjah Express',
    userId,
    isDemo: true,
  });
  await transferStock({
    organizationId,
    productId: bySku('SUS-SHK-PRADO').id,
    sourceWarehouseId: whDxb.id,
    destWarehouseId: whShj.id,
    quantity: 20,
    referenceNumber: 'TRF-2026-017',
    notes: 'Prado campaign allocation',
    userId,
    isDemo: true,
  });

  // Historical Sales Orders & Dispatches (consuming FIFO layers!)
  const [so1] = await db
    .insert(salesOrders)
    .values({
      organizationId,
      orderNumber: 'SO-2026-4101',
      customerId: custFuttaim.id,
      warehouseId: whDxb.id,
      orderDate: daysAgo(12),
      subtotal: '39150.00',
      taxAmount: '1957.50',
      totalAmount: '41107.50',
      status: 'DISPATCHED',
      isDemo: true,
    })
    .returning();

  const out1 = await postOutward({
    organizationId,
    productId: bySku('BRK-ROT-LC200').id,
    warehouseId: whDxb.id,
    movementType: 'SALES_DISPATCH',
    quantity: 60,
    sourceDocType: 'SO',
    sourceDocId: String(so1.id),
    referenceNumber: so1.orderNumber,
    transactionDate: daysAgo(11),
    userId,
    isDemo: true,
  });
  const out2 = await postOutward({
    organizationId,
    productId: bySku('BRK-PAD-PATRL').id,
    warehouseId: whDxb.id,
    movementType: 'SALES_DISPATCH',
    quantity: 70,
    sourceDocType: 'SO',
    sourceDocId: String(so1.id),
    referenceNumber: so1.orderNumber,
    transactionDate: daysAgo(11),
    userId,
    isDemo: true,
  });
  await postOutward({
    organizationId,
    productId: bySku('FLT-OIL-TOY01').id,
    warehouseId: whDxb.id,
    movementType: 'SALES_DISPATCH',
    quantity: 120,
    sourceDocType: 'SO',
    sourceDocId: String(so1.id),
    referenceNumber: so1.orderNumber,
    transactionDate: daysAgo(11),
    userId,
    isDemo: true,
  });

  await db.update(salesOrders).set({ totalCogs: (out1.totalCogs + out2.totalCogs).toFixed(2) }).where(eq(salesOrders.id, so1.id));
  await db.insert(salesOrderLines).values([
    { salesOrderId: so1.id, productId: bySku('BRK-ROT-LC200').id, quantity: '60', dispatchedQty: '60', unitPrice: '345', lineTotal: '20700.00', lineCogs: out1.totalCogs.toFixed(2) },
    { salesOrderId: so1.id, productId: bySku('BRK-PAD-PATRL').id, quantity: '70', dispatchedQty: '70', unitPrice: '210', lineTotal: '14700.00', lineCogs: out2.totalCogs.toFixed(2) },
    { salesOrderId: so1.id, productId: bySku('FLT-OIL-TOY01').id, quantity: '120', dispatchedQty: '120', unitPrice: '31.25', lineTotal: '3750.00', lineCogs: '1884.00' },
  ]);

  // Active Sales Order with Live Reservation
  const [so2] = await db
    .insert(salesOrders)
    .values({
      organizationId,
      orderNumber: 'SO-2026-4108',
      customerId: custEmirates.id,
      warehouseId: whDxb.id,
      orderDate: daysAgo(2),
      subtotal: '16500.00',
      taxAmount: '825.00',
      totalAmount: '17325.00',
      status: 'RESERVED',
      isDemo: true,
    })
    .returning();

  await db.insert(salesOrderLines).values([
    { salesOrderId: so2.id, productId: bySku('BRK-ROT-LC200').id, quantity: '20', reservedQty: '20', unitPrice: '345', lineTotal: '6900.00' },
    { salesOrderId: so2.id, productId: bySku('ENG-SPK-IRID6').id, quantity: '40', reservedQty: '40', unitPrice: '125', lineTotal: '5000.00' },
    { salesOrderId: so2.id, productId: bySku('FLT-OIL-TOY01').id, quantity: '140', reservedQty: '140', unitPrice: '32.85', lineTotal: '4600.00' },
  ]);

  await createReservation({
    organizationId,
    productId: bySku('BRK-ROT-LC200').id,
    warehouseId: whDxb.id,
    quantity: 20,
    sourceDocType: 'SALES_ORDER',
    sourceDocId: String(so2.id),
    referenceNumber: so2.orderNumber,
    userId,
    notes: 'Allocated for Emirates Fleet scheduled brake overhaul',
  });
  await createReservation({
    organizationId,
    productId: bySku('ENG-SPK-IRID6').id,
    warehouseId: whDxb.id,
    quantity: 40,
    sourceDocType: 'SALES_ORDER',
    sourceDocId: String(so2.id),
    referenceNumber: so2.orderNumber,
    userId,
  });

  // Picking tasks for SO-2026-4108
  await db.insert(pickingTasks).values([
    { organizationId, pickNumber: 'PCK-2026-881', waveNumber: 'WAVE-DXB-24', salesOrderId: so2.id, warehouseId: whDxb.id, productId: bySku('BRK-ROT-LC200').id, binCode: 'A-R1-S1-01', strategy: 'FIFO', quantity: '20', status: 'IN_PROGRESS', assignedTo: 'Rashid K.' },
    { organizationId, pickNumber: 'PCK-2026-882', waveNumber: 'WAVE-DXB-24', salesOrderId: so2.id, warehouseId: whDxb.id, productId: bySku('ENG-SPK-IRID6').id, binCode: 'B-R2-S1-01', strategy: 'FIFO', quantity: '40', status: 'PENDING', assignedTo: 'Saeed M.' },
  ]);

  // Invoices & Payments (AR)
  const [inv1] = await db
    .insert(invoices)
    .values({
      organizationId,
      invoiceNumber: 'INV-2026-7012',
      customerId: custFuttaim.id,
      salesOrderId: so1.id,
      invoiceDate: daysAgo(11),
      dueDate: daysFromNow(34),
      totalAmount: '41107.50',
      paidAmount: '25000.00',
      balanceDue: '16107.50',
      status: 'PARTIAL',
      isDemo: true,
    })
    .returning();

  await db.insert(payments).values({
    organizationId,
    paymentNumber: 'PAY-2026-3011',
    invoiceId: inv1.id,
    customerId: custFuttaim.id,
    paymentDate: daysAgo(3),
    amount: '25000.00',
    method: 'BANK_TRANSFER',
    reference: 'ENBD-TT-88412',
    createdBy: userId,
  });

  await db.insert(invoices).values([
    {
      organizationId,
      invoiceNumber: 'INV-2026-6988',
      customerId: custApex.id,
      invoiceDate: daysAgo(48),
      dueDate: daysAgo(18),
      totalAmount: '18420.00',
      paidAmount: '0.00',
      balanceDue: '18420.00',
      status: 'OVERDUE',
      isDemo: true,
    },
    {
      organizationId,
      invoiceNumber: 'INV-2026-7004',
      customerId: custMajid.id,
      invoiceDate: daysAgo(21),
      dueDate: daysFromNow(9),
      totalAmount: '27900.00',
      paidAmount: '27900.00',
      balanceDue: '0.00',
      status: 'PAID',
      isDemo: true,
    },
  ]);

  // CRM Leads & Quotations
  await db.insert(crmLeads).values([
    { organizationId, leadNumber: 'LD-2026-091', companyName: 'Al-Habtoor Fleet Maintenance', contactName: 'Hassan Yousef', email: 'h.yousef@example.com', phone: '+971 50 412 8821', stage: 'QUOTED', expectedValue: '145000.00', source: 'Referral', isDemo: true },
    { organizationId, leadNumber: 'LD-2026-092', companyName: 'Desert Offroad Customs', contactName: 'Karim Nassar', email: 'karim@example.com', phone: '+971 52 908 1134', stage: 'ENQUIRY', expectedValue: '62000.00', source: 'Trade Show', isDemo: true },
    { organizationId, leadNumber: 'LD-2026-093', companyName: 'Capital Euro Garage', contactName: 'Layla Saeed', email: 'layla@example.com', phone: '+971 55 771 2049', stage: 'QUALIFIED', expectedValue: '88000.00', source: 'Inbound Web', isDemo: true },
  ]);

  const [qt1] = await db
    .insert(quotations)
    .values({
      organizationId,
      quoteNumber: 'QT-2026-512',
      customerId: custGulf.id,
      warehouseId: whDxb.id,
      quoteDate: daysAgo(3),
      validUntil: daysFromNow(27),
      subtotal: '24800.00',
      discountPct: '8.50',
      taxAmount: '1134.60',
      totalAmount: '23826.60',
      status: 'PENDING_APPROVAL',
      notes: 'Discount > 7% flagged for Sales Director approval',
      createdBy: userId,
    })
    .returning();

  await db.insert(quotationLines).values([
    { quotationId: qt1.id, productId: bySku('ENG-INJ-DIESL').id, quantity: '10', unitPrice: '1390', lineTotal: '13900.00' },
    { quotationId: qt1.id, productId: bySku('SUS-SHK-PRADO').id, quantity: '40', unitPrice: '272.50', lineTotal: '10900.00' },
  ]);

  // Procurement: Requisition, RFQ + 3 Supplier Quotations, POs, GRN, QC, 3-Way Match
  await db.insert(purchaseRequisitions).values([
    { organizationId, reqNumber: 'PR-2026-301', warehouseId: whDxb.id, productId: bySku('COL-RAD-PATRL').id, requestedQty: '30', estimatedUnitCost: '480', reason: 'Below reorder level (12 available vs 16 ROP)', status: 'PENDING', requestedBy: userId },
    { organizationId, reqNumber: 'PR-2026-302', warehouseId: whDxb.id, productId: bySku('ENG-INJ-DIESL').id, requestedQty: '24', estimatedUnitCost: '820', reason: 'Below reorder level (15 available vs 20 ROP)', status: 'APPROVED', requestedBy: userId },
  ]);

  const [rfq1] = await db
    .insert(rfqs)
    .values({ organizationId, rfqNumber: 'RFQ-2026-118', productId: bySku('COL-RAD-PATRL').id, quantity: '30', status: 'COMPARED' })
    .returning();

  await db.insert(supplierQuotations).values([
    { rfqId: rfq1.id, supplierId: supDenso.id, quotedUnitPrice: '475.00', leadTimeDays: 28, notes: 'OEM genuine — sea freight Jebel Ali', isSelected: true },
    { rfqId: rfq1.id, supplierId: supBosch.id, quotedUnitPrice: '498.00', leadTimeDays: 18, notes: 'Air consolidation available', isSelected: false },
    { rfqId: rfq1.id, supplierId: supMahle.id, quotedUnitPrice: '462.00', leadTimeDays: 34, notes: 'Standard aftermarket grade', isSelected: false },
  ]);

  const [po1] = await db
    .insert(purchaseOrders)
    .values({
      organizationId,
      poNumber: 'PO-2026-9041',
      supplierId: supBrembo.id,
      warehouseId: whDxb.id,
      orderDate: daysAgo(29),
      expectedDate: daysFromNow(4),
      subtotal: '34200.00',
      freightEstimate: '2150.00',
      customsEstimate: '1710.00',
      totalAmount: '38060.00',
      status: 'PARTIAL_RECEIPT',
      isDemo: true,
    })
    .returning();

  const [poLine1] = await db
    .insert(purchaseOrderLines)
    .values({ purchaseOrderId: po1.id, productId: bySku('BRK-ROT-LC200').id, quantity: '120', receivedQty: '90', unitCost: '218', lineTotal: '26160.00' })
    .returning();

  const [grn1] = await db
    .insert(goodsReceipts)
    .values({
      organizationId,
      grnNumber: 'GRN-2026-104',
      purchaseOrderId: po1.id,
      warehouseId: whDxb.id,
      receiptDate: daysAgo(18),
      freightTotal: '1350.00',
      customsTotal: '990.00',
      insuranceTotal: '120.00',
      otherCostTotal: '0.00',
      isEstimatedLandedCost: false,
      qcStatus: 'PASSED',
      status: 'POSTED',
      receivedBy: userId,
    })
    .returning();

  await db.insert(goodsReceiptLines).values({
    goodsReceiptId: grn1.id,
    poLineId: poLine1.id,
    productId: bySku('BRK-ROT-LC200').id,
    quantityReceived: '90',
    unitPurchaseCost: '218.00',
    landedUnitCost: '245.33',
  });

  await db.insert(qualityInspections).values({
    organizationId,
    inspectionNumber: 'QC-2026-210',
    goodsReceiptId: grn1.id,
    productId: bySku('BRK-ROT-LC200').id,
    inspectedQty: '90',
    passedQty: '90',
    rejectedQty: '0',
    result: 'PASSED',
    notes: 'Surface finish & runout tolerances verified per Brembo spec.',
    inspectedBy: userId,
  });

  await db.insert(supplierInvoices).values({
    organizationId,
    invoiceNumber: 'SINV-BRB-8812',
    purchaseOrderId: po1.id,
    supplierId: supBrembo.id,
    poAmount: '26160.00',
    grnAmount: '19620.00',
    invoiceAmount: '20410.00',
    varianceAmount: '790.00',
    matchStatus: 'VARIANCE_FLAGGED',
  });

  // Overdue PO for Control Tower alert
  await db.insert(purchaseOrders).values({
    organizationId,
    poNumber: 'PO-2026-9034',
    supplierId: supMonroe.id,
    warehouseId: whDxb.id,
    orderDate: daysAgo(35),
    expectedDate: daysAgo(5),
    subtotal: '14800.00',
    freightEstimate: '920.00',
    customsEstimate: '740.00',
    totalAmount: '16460.00',
    status: 'SENT',
    notes: '5 days overdue — port congestion in Antwerp',
    isDemo: true,
  });

  // Logistics Shipments (Manual Entry / No Fabricated Live GPS)
  const [shp1] = await db
    .insert(shipments)
    .values({
      organizationId,
      shipmentNumber: 'SHP-IN-2026-441',
      direction: 'INBOUND',
      referenceDocType: 'PO',
      referenceDocNumber: 'PO-2026-9041',
      carrier: 'Maersk Line',
      trackingNumber: 'MSKU-9041827',
      origin: 'Genoa Port, Italy',
      destination: 'Jebel Ali Port, Dubai',
      freightCost: '2150.00',
      customsStatus: 'PENDING',
      eta: daysFromNow(4),
      status: 'IN_TRANSIT',
      isManualUpdate: true,
      isDemo: true,
    })
    .returning();

  await db.insert(shipmentEvents).values([
    { shipmentId: shp1.id, eventDate: daysAgo(14), location: 'Genoa Port, Italy', status: 'DISPATCHED', description: 'Container departed origin terminal', updatedBy: 'Procurement Team' },
    { shipmentId: shp1.id, eventDate: daysAgo(5), location: 'Suez Canal Transit', status: 'IN_TRANSIT', description: 'Vessel passed Suez northbound check', updatedBy: 'Manual carrier manifest' },
  ]);

  await db.insert(shipments).values({
    organizationId,
    shipmentNumber: 'SHP-IN-2026-438',
    direction: 'INBOUND',
    referenceDocType: 'PO',
    referenceDocNumber: 'PO-2026-9034',
    carrier: 'CMA CGM',
    trackingNumber: 'CMAU-5510293',
    origin: 'Antwerp, Belgium',
    destination: 'Jebel Ali Port, Dubai',
    freightCost: '920.00',
    customsStatus: 'HELD',
    eta: daysAgo(2),
    status: 'DELAYED',
    isManualUpdate: true,
    isDemo: true,
  });

  // Cycle Count awaiting approval
  const [cnt1] = await db
    .insert(stockCounts)
    .values({
      organizationId,
      countNumber: 'CNT-2026-019',
      warehouseId: whDxb.id,
      countType: 'CYCLE',
      isBlind: true,
      status: 'PENDING_APPROVAL',
      notes: 'Q4 Class-A brake parts blind cycle count',
      createdBy: userId,
    })
    .returning();

  await db.insert(stockCountLines).values({
    countId: cnt1.id,
    productId: bySku('BRK-PAD-PATRL').id,
    systemQty: '135.0000',
    countedQty: '133.0000',
    varianceQty: '-2.0000',
    unitCost: '126.0000',
    varianceValue: '-252.0000',
  });

  // Approval Requests
  await db.insert(approvalRequests).values([
    {
      organizationId,
      requestType: 'STOCK_ADJUSTMENT',
      entityType: 'stock_count',
      entityId: cnt1.id,
      referenceNumber: 'CNT-2026-019',
      title: 'Approve cycle count variance (-2 units)',
      description: 'Blind cycle count on BRK-PAD-PATRL at WH-DXB identified 2 missing sets (AED -252.00).',
      amountValue: '252.00',
      status: 'PENDING',
      requestedBy: userId,
    },
    {
      organizationId,
      requestType: 'DISCOUNT',
      entityType: 'quotation',
      entityId: qt1.id,
      referenceNumber: 'QT-2026-512',
      title: 'Approve 8.5% fleet discount',
      description: 'Gulf Commercial Transport quote exceeds 7% standard discount limit.',
      amountValue: '2108.00',
      status: 'PENDING',
      requestedBy: userId,
    },
  ]);

  // Notifications
  await db.insert(notifications).values([
    { organizationId, severity: 'CRITICAL', category: 'INVENTORY', title: 'Reorder alert: COL-RAD-PATRL', message: 'Available stock (12) is below reorder level (16) at WH-DXB.', entityType: 'product', entityId: String(bySku('COL-RAD-PATRL').id) },
    { organizationId, severity: 'WARNING', category: 'PROCUREMENT', title: 'Overdue PO-2026-9034', message: 'Monroe Tenneco shipment is 5 days past expected arrival date.', entityType: 'purchase_order', entityId: 'PO-2026-9034' },
    { organizationId, severity: 'WARNING', category: 'APPROVAL', title: 'Pending 3-way match variance', message: 'Supplier invoice SINV-BRB-8812 has AED 790.00 variance against GRN.', entityType: 'supplier_invoice', entityId: 'SINV-BRB-8812' },
    { organizationId, severity: 'INFO', category: 'APPROVAL', title: 'Cycle count CNT-2026-019 awaiting approval', message: 'Variance of -2 units requires manager authorization before ledger posting.', entityType: 'stock_count', entityId: String(cnt1.id) },
  ]);

  // Demand Forecasts (Explainable statistical baseline)
  const forecastPeriods = ['2027-01', '2027-02', '2027-03'];
  for (const skuCode of ['BRK-ROT-LC200', 'BRK-PAD-PATRL', 'FLT-OIL-TOY01', 'ENG-SPK-IRID6']) {
    const prod = bySku(skuCode);
    const baseMonthly = Number(prod.avgDailyDemand) * 30;
    for (let i = 0; i < forecastPeriods.length; i++) {
      const seasonFactor = 1 + (i === 1 ? 0.08 : i === 2 ? 0.12 : 0.02);
      const pred = baseMonthly * seasonFactor;
      await db.insert(forecasts).values({
        organizationId,
        productId: prod.id,
        warehouseId: whDxb.id,
        forecastPeriod: forecastPeriods[i],
        predictedQty: pred.toFixed(2),
        lowerBound: (pred * 0.86).toFixed(2),
        upperBound: (pred * 1.14).toFixed(2),
        actualQty: i === 0 ? (pred * 0.96).toFixed(2) : null,
        mapePct: i === 0 ? '4.10' : null,
        modelName: 'Seasonal Exponential Smoothing (ETS)',
        modelVersion: 'v1.2',
        rationale: `Derived from ${prod.avgDailyDemand} avg daily demand, CV=${prod.demandCv}, GCC Q1 service seasonality.`,
      });
    }
  }

  // AI Recommendations
  await db.insert(aiRecommendations).values([
    {
      organizationId,
      category: 'REPLENISHMENT',
      severity: 'HIGH',
      title: 'Expedite replenishment for COL-RAD-PATRL',
      rationale: 'Current available stock at WH-DXB is 12 units (15 days of cover) vs 28-day Denso lead time. Projected stockout before next vessel arrives.',
      recommendedAction: 'Create Purchase Order for 30 units with Denso Asia-Pacific (MOQ 10).',
      payloadJson: { skuCode: 'COL-RAD-PATRL', suggestedQty: 30 },
      status: 'PENDING',
    },
    {
      organizationId,
      category: 'DEAD_STOCK',
      severity: 'MEDIUM',
      title: 'Liquidate aged SUS-ARM-AUDI stock (>365 days)',
      rationale: '22 units valued at AED 7,524.00 have been sitting in FIFO layer for 410 days with only 0.08 units/day movement (Class C/Z/N).',
      recommendedAction: 'Offer 15% bundle discount to Apex German Motors & Capital Euro Garage.',
      payloadJson: { skuCode: 'SUS-ARM-AUDI', ageDays: 410, valueAed: 7524 },
      status: 'PENDING',
    },
    {
      organizationId,
      category: 'SUPPLIER_RISK',
      severity: 'MEDIUM',
      title: 'Diversify Monroe Tenneco supply lane',
      rationale: 'On-time delivery dropped to 83.5% with active overdue PO-2026-9034 held at customs.',
      recommendedAction: 'Increase safety stock for SUS-SHK-PRADO from 18 to 26 units and qualify secondary EU distributor.',
      payloadJson: { supplierCode: 'SUP-MONRO', onTimePct: 83.5 },
      status: 'PENDING',
    },
  ]);

  return { seeded: true, message: 'Demonstration ERP dataset initialized across all modules.' };
}
