import { eq, inArray } from 'drizzle-orm';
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
  inventoryTransactions,
  invoices,
  notifications,
  payments,
  pickingTasks,
  productCategories,
  productSuppliers,
  products,
  purchaseOrderLines,
  purchaseOrders,
  purchaseRequisitions,
  qualityInspections,
  returns,
  rfqs,
  salesOrderLines,
  salesOrders,
  shipmentEvents,
  shipments,
  stockCountLines,
  stockCounts,
  stockTransfers,
  supplierInvoices,
  supplierQuotations,
  suppliers,
  warehouseLocations,
  warehouses,
} from '../db/schema.ts';
import { createReservation, postInward, postOutward, round2, round4, transferStock } from './inventoryEngine.ts';

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 86400 * 1000);
}

function daysFromNow(n: number): Date {
  return new Date(Date.now() + n * 86400 * 1000);
}

const COMPLETION_MARKER_TITLE = 'Expedite Mercedes GDI injector PO (ENG-INJ-MERC)';

let activeBigSeed: Promise<Record<string, unknown>> | null = null;

export async function seedBigDemoData(organizationId: number, userId?: number | null) {
  if (activeBigSeed) return activeBigSeed;
  activeBigSeed = runBigSeed(organizationId, userId).finally(() => {
    activeBigSeed = null;
  });
  return activeBigSeed;
}

async function runWithConcurrency<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await fn(current);
    }
  });
  await Promise.all(workers);
}

async function runBigSeed(organizationId: number, userId?: number | null) {
  // Fast completion idempotency guard: only skip when the final phase committed cleanly
  const doneMarker = await db
    .select({ id: aiRecommendations.id })
    .from(aiRecommendations)
    .where(eq(aiRecommendations.title, COMPLETION_MARKER_TITLE))
    .limit(1);
  if (doneMarker.length > 0) {
    return {
      seeded: false,
      message: 'Big demo dataset is already loaded in this workspace.',
    };
  }

  // Load org categories & warehouses
  const existingCats = await db
    .select()
    .from(productCategories)
    .where(eq(productCategories.organizationId, organizationId));
  const catByCode = new Map(existingCats.map((c) => [c.code, c.id]));

  const existingBranches = await db
    .select()
    .from(branches)
    .where(eq(branches.organizationId, organizationId));
  const branchByCode = new Map(existingBranches.map((b) => [b.code, b]));

  const branchSpecs = [
    { organizationId, code: 'RAK-PT', name: 'Ras Al Khaimah Port Hub', city: 'Ras Al Khaimah', country: 'UAE' },
    { organizationId, code: 'ALN-SV', name: 'Al Ain Service Depot', city: 'Al Ain', country: 'UAE' },
  ].filter((b) => !branchByCode.has(b.code));
  if (branchSpecs.length > 0) {
    const insertedBranches = await db.insert(branches).values(branchSpecs).returning();
    for (const b of insertedBranches) branchByCode.set(b.code, b);
  }

  const existingWhs = await db
    .select()
    .from(warehouses)
    .where(eq(warehouses.organizationId, organizationId));
  const whByCode = new Map(existingWhs.map((w) => [w.code, w]));

  const whSpecs = [
    {
      organizationId,
      branchId: branchByCode.get('RAK-PT')!.id,
      code: 'WH-RAK',
      name: 'RAK Maritime Logistics Hub',
      city: 'Ras Al Khaimah',
      address: 'Zone 4, Al Hamra Industrial Park',
      capacityUnits: 42000,
      costingMethod: 'FIFO',
      isDemo: true,
    },
    {
      organizationId,
      branchId: branchByCode.get('ALN-SV')!.id,
      code: 'WH-ALN',
      name: 'Al Ain Sanaiya Parts Depot',
      city: 'Al Ain',
      address: 'Sanaiya Block 12, Street 7',
      capacityUnits: 25000,
      costingMethod: 'FIFO',
      isDemo: true,
    },
  ].filter((w) => !whByCode.has(w.code));

  let warehousesAdded = 0;
  if (whSpecs.length > 0) {
    const insertedWhs = await db.insert(warehouses).values(whSpecs).returning();
    for (const w of insertedWhs) whByCode.set(w.code, w);
    warehousesAdded = insertedWhs.length;
  }

  const whDxb = whByCode.get('WH-DXB')!;
  const whAuh = whByCode.get('WH-AUH')!;
  const whShj = whByCode.get('WH-SHJ')!;
  const whRak = whByCode.get('WH-RAK')!;
  const whAln = whByCode.get('WH-ALN')!;

  // Add bin locations if missing
  const existingLocs = await db
    .select({ warehouseId: warehouseLocations.warehouseId, binCode: warehouseLocations.binCode })
    .from(warehouseLocations)
    .where(inArray(warehouseLocations.warehouseId, [whDxb.id, whRak.id, whAln.id]));
  const locKeys = new Set(existingLocs.map((l) => `${l.warehouseId}::${l.binCode}`));
  const locSpecs = [
    { warehouseId: whDxb.id, zone: 'B', rack: 'R3', shelf: 'S1', binCode: 'B-R3-S1-01', locationType: 'STORAGE' },
    { warehouseId: whDxb.id, zone: 'B', rack: 'R3', shelf: 'S2', binCode: 'B-R3-S2-02', locationType: 'STORAGE' },
    { warehouseId: whDxb.id, zone: 'D', rack: 'R1', shelf: 'S1', binCode: 'D-DMG-01', locationType: 'DAMAGED' },
    { warehouseId: whDxb.id, zone: 'D', rack: 'R2', shelf: 'S1', binCode: 'D-HVY-01', locationType: 'STORAGE' },
    { warehouseId: whRak.id, zone: 'A', rack: 'R1', shelf: 'S1', binCode: 'R-A1-01', locationType: 'PICKING' },
    { warehouseId: whRak.id, zone: 'A', rack: 'R2', shelf: 'S1', binCode: 'R-A2-01', locationType: 'STORAGE' },
    { warehouseId: whRak.id, zone: 'C', rack: 'R1', shelf: 'S1', binCode: 'R-RCV-01', locationType: 'RECEIVING' },
    { warehouseId: whAln.id, zone: 'A', rack: 'R1', shelf: 'S1', binCode: 'L-A1-01', locationType: 'PICKING' },
    { warehouseId: whAln.id, zone: 'B', rack: 'R1', shelf: 'S1', binCode: 'L-B1-01', locationType: 'STORAGE' },
  ].filter((l) => !locKeys.has(`${l.warehouseId}::${l.binCode}`));
  if (locSpecs.length > 0) {
    await db.insert(warehouseLocations).values(locSpecs);
  }

  // 2. Suppliers (idempotent bulk insert)
  const existingSuppliers = await db.select().from(suppliers).where(eq(suppliers.organizationId, organizationId));
  const supByCode = new Map(existingSuppliers.map((s) => [s.code, s]));
  const supplierSpecs = [
    { organizationId, code: 'SUP-ZF', name: 'ZF Friedrichshafen AG', country: 'Germany', contactName: 'Lukas Schneider', email: 'me.supply@zf.example', phone: '+49 7541 770', paymentTermsDays: 45, leadTimeDays: 20, onTimeDeliveryPct: '97.20', qualityPct: '99.50', isDemo: true },
    { organizationId, code: 'SUP-NGK', name: 'NGK Spark Plug Middle East', country: 'Japan', contactName: 'Hiroshi Tanaka', email: 'trade@ngk-me.example', phone: '+971 4 886 4100', paymentTermsDays: 30, leadTimeDays: 14, onTimeDeliveryPct: '96.80', qualityPct: '99.40', isDemo: true },
    { organizationId, code: 'SUP-VALEO', name: 'Valeo Service France', country: 'France', contactName: 'Claire Moreau', email: 'export@valeo-svc.example', phone: '+33 1 40 55 20', paymentTermsDays: 45, leadTimeDays: 22, onTimeDeliveryPct: '92.10', qualityPct: '98.20', isDemo: true },
    { organizationId, code: 'SUP-CONTI', name: 'Continental Aftermarket GmbH', country: 'Germany', contactName: 'Stefan Braun', email: 'orders@conti-am.example', phone: '+49 69 7603 1', paymentTermsDays: 45, leadTimeDays: 19, onTimeDeliveryPct: '95.40', qualityPct: '98.80', isDemo: true },
    { organizationId, code: 'SUP-AISIN', name: 'AISIN Seiki Asia Trading', country: 'Japan', contactName: 'Yuki Watanabe', email: 'parts@aisin-asia.example', phone: '+81 566 24 8231', paymentTermsDays: 60, leadTimeDays: 27, onTimeDeliveryPct: '93.70', qualityPct: '99.10', isDemo: true },
    { organizationId, code: 'SUP-KYB', name: 'KYB Corporation Suspension', country: 'Japan', contactName: 'Takumi Ito', email: 'sales@kyb-jp.example', phone: '+81 3 3435 3511', paymentTermsDays: 45, leadTimeDays: 25, onTimeDeliveryPct: '90.40', qualityPct: '98.50', isDemo: true },
    { organizationId, code: 'SUP-GATES', name: 'Gates Europe NV', country: 'Belgium', contactName: 'Sophie Peeters', email: 'emea@gates.example', phone: '+32 53 762 711', paymentTermsDays: 30, leadTimeDays: 17, onTimeDeliveryPct: '94.60', qualityPct: '98.60', isDemo: true },
    { organizationId, code: 'SUP-BILST', name: 'Bilstein Performance GmbH', country: 'Germany', contactName: 'Andreas Richter', email: 'dist@bilstein.example', phone: '+49 2333 7910', paymentTermsDays: 30, leadTimeDays: 23, onTimeDeliveryPct: '89.20', qualityPct: '99.30', isDemo: true },
    { organizationId, code: 'SUP-DELPH', name: 'Delphi Technologies UAE', country: 'UK', contactName: 'Oliver Grant', email: 'gcc@delphi.example', phone: '+971 4 881 7740', paymentTermsDays: 30, leadTimeDays: 15, onTimeDeliveryPct: '91.90', qualityPct: '97.90', isDemo: true },
    { organizationId, code: 'SUP-MANN', name: 'Mann+Hummel Filtration', country: 'Germany', contactName: 'Hannah Koch', email: 'orders@mann-hummel.example', phone: '+49 7141 980', paymentTermsDays: 45, leadTimeDays: 16, onTimeDeliveryPct: '96.10', qualityPct: '99.00', isDemo: true },
  ].filter((s) => !supByCode.has(s.code));

  let suppliersAdded = 0;
  if (supplierSpecs.length > 0) {
    const inserted = await db.insert(suppliers).values(supplierSpecs).returning();
    for (const s of inserted) supByCode.set(s.code, s);
    suppliersAdded = inserted.length;
  }

  // 3. Customers (idempotent bulk insert)
  const existingCustomers = await db.select().from(customers).where(eq(customers.organizationId, organizationId));
  const custByCode = new Map(existingCustomers.map((c) => [c.code, c]));
  const customerSpecs = [
    { organizationId, code: 'CUS-1006', name: 'Al-Tayer Motors Workshop', segment: 'Dealer', contactName: 'Khalid Al-Mulla', email: 'parts@altayer.example', phone: '+971 4 282 1100', city: 'Dubai', creditLimit: '520000.00', paymentTermsDays: 45, isDemo: true },
    { organizationId, code: 'CUS-1007', name: 'AW Rostamani Service Hub', segment: 'Dealer', contactName: 'Saeed Al-Falasi', email: 'spares@awr.example', phone: '+971 4 295 4400', city: 'Dubai', creditLimit: '480000.00', paymentTermsDays: 45, isDemo: true },
    { organizationId, code: 'CUS-1008', name: 'Dubai Taxi Fleet Maintenance', segment: 'Fleet', contactName: 'Mona Al-Hashimi', email: 'fleet@dtc.example', phone: '+971 4 208 0808', city: 'Dubai', creditLimit: '650000.00', paymentTermsDays: 60, isDemo: true },
    { organizationId, code: 'CUS-1009', name: 'Careem Captain Service Partners', segment: 'Fleet', contactName: 'Bilal Ahmad', email: 'ops@captain-svc.example', phone: '+971 4 510 2211', city: 'Dubai', creditLimit: '220000.00', paymentTermsDays: 30, isDemo: true },
    { organizationId, code: 'CUS-1010', name: 'Bavaria Euro Auto Care', segment: 'Workshop', contactName: 'Dieter Kraus', email: 'stores@bavaria-auto.example', phone: '+971 4 347 8890', city: 'Dubai', creditLimit: '140000.00', paymentTermsDays: 30, isDemo: true },
    { organizationId, code: 'CUS-1011', name: 'Al-Masood Auto Center', segment: 'Dealer', contactName: 'Rashid Al-Qubaisi', email: 'orders@almasood.example', phone: '+971 2 622 4400', city: 'Abu Dhabi', creditLimit: '380000.00', paymentTermsDays: 45, isDemo: true },
    { organizationId, code: 'CUS-1012', name: 'Emirates National Transport', segment: 'Fleet', contactName: 'Yasser Ibrahim', email: 'maint@ent.example', phone: '+971 2 555 7711', city: 'Abu Dhabi', creditLimit: '300000.00', paymentTermsDays: 45, isDemo: true },
    { organizationId, code: 'CUS-1013', name: 'Sharjah Precision Garages', segment: 'Wholesale', contactName: 'Imran Qureshi', email: 'buy@shjprecision.example', phone: '+971 6 544 8812', city: 'Sharjah', creditLimit: '160000.00', paymentTermsDays: 30, isDemo: true },
    { organizationId, code: 'CUS-1014', name: 'Oasis 4x4 Overland Outfitters', segment: 'Retail', contactName: 'Zaid Al-Harbi', email: 'shop@oasis4x4.example', phone: '+971 4 388 9944', city: 'Dubai', creditLimit: '90000.00', paymentTermsDays: 15, isDemo: true },
    { organizationId, code: 'CUS-1015', name: 'RAK Heavy Equipment Co.', segment: 'Fleet', contactName: 'Ali Al-Zaabi', email: 'spares@rakheavy.example', phone: '+971 7 244 6622', city: 'Ras Al Khaimah', creditLimit: '240000.00', paymentTermsDays: 45, isDemo: true },
    { organizationId, code: 'CUS-1016', name: 'Al Ain Desert Cruisers', segment: 'Workshop', contactName: 'Sultan Al-Ketbi', email: 'garage@aadesert.example', phone: '+971 3 721 4455', city: 'Al Ain', creditLimit: '110000.00', paymentTermsDays: 30, isDemo: true },
    { organizationId, code: 'CUS-1017', name: 'Fujairah Marine & Auto Parts', segment: 'Wholesale', contactName: 'Nasser Al-Shamsi', email: 'trade@fujauto.example', phone: '+971 9 223 1188', city: 'Fujairah', creditLimit: '175000.00', paymentTermsDays: 30, isDemo: true },
    { organizationId, code: 'CUS-1018', name: 'Ajman Express Spare Trading', segment: 'Wholesale', contactName: 'Arif Siddiqui', email: 'sales@ajmanexp.example', phone: '+971 6 742 3399', city: 'Ajman', creditLimit: '150000.00', paymentTermsDays: 30, isDemo: true },
    { organizationId, code: 'CUS-1019', name: 'SilberArrows Luxury Workshop', segment: 'Workshop', contactName: 'James Thornton', email: 'parts@silberarrows.example', phone: '+971 4 380 5524', city: 'Dubai', creditLimit: '190000.00', paymentTermsDays: 30, isDemo: true },
    { organizationId, code: 'CUS-1020', name: 'Premier Rent-a-Car Fleet', segment: 'Fleet', contactName: 'Deepak Nair', email: 'maint@premier-rac.example', phone: '+971 4 299 4401', city: 'Dubai', creditLimit: '260000.00', paymentTermsDays: 30, isDemo: true },
    { organizationId, code: 'CUS-1021', name: 'Gargash Fleet Solutions', segment: 'Dealer', contactName: 'Amira Hassan', email: 'orders@gargash-fs.example', phone: '+971 4 316 9000', city: 'Dubai', creditLimit: '410000.00', paymentTermsDays: 45, isDemo: true },
    { organizationId, code: 'CUS-1022', name: 'Al-Nabooda Parts Desk', segment: 'Dealer', contactName: 'Fadi Khoury', email: 'desk@nabooda.example', phone: '+971 4 705 3300', city: 'Dubai', creditLimit: '390000.00', paymentTermsDays: 45, isDemo: true },
    { organizationId, code: 'CUS-1023', name: 'Northern Emirates Cold Chain', segment: 'Fleet', contactName: 'Reza Moradi', email: 'fleet@necold.example', phone: '+971 7 228 9900', city: 'Ras Al Khaimah', creditLimit: '210000.00', paymentTermsDays: 45, isDemo: true },
    { organizationId, code: 'CUS-1024', name: 'Royal Auto Detailing & Service', segment: 'Retail', contactName: 'Maya Darwish', email: 'service@royalauto.example', phone: '+971 3 764 2210', city: 'Al Ain', creditLimit: '75000.00', paymentTermsDays: 15, isDemo: true },
    { organizationId, code: 'CUS-1025', name: 'Jebel Ali Logistics Fleet', segment: 'Fleet', contactName: 'Vikram Patel', email: 'parts@jafzafleet.example', phone: '+971 4 881 9090', city: 'Dubai', creditLimit: '340000.00', paymentTermsDays: 45, isDemo: true },
  ].filter((c) => !custByCode.has(c.code));

  let customersAdded = 0;
  if (customerSpecs.length > 0) {
    const inserted = await db.insert(customers).values(customerSpecs).returning();
    for (const c of inserted) custByCode.set(c.code, c);
    customersAdded = inserted.length;
  }
  const allCustomers = Array.from(custByCode.values()).sort((a, b) => a.id - b.id);

  // 4. 48 automotive spare-parts SKUs (idempotent bulk insert)
  const skuSpecs = [
    { sku: 'BRK-CAL-BMWM5', part: 'BC-8841L', oem: '34116891303', name: 'Front 6-Piston Brake Caliper — BMW X5/M', brand: 'Brembo', cat: 'BRK', make: 'BMW', model: 'X5 G05 / M5', year: '2019–2025', buy: 980, sell: 1590, rop: 8, ss: 4, moq: 6, lt: 24, demand: 0.4, cv: 0.38, abc: 'A', xyz: 'Y', fsn: 'S', sup: 'SUP-BREMB', ageDays: 45, qty: 18, wh: 'WH-DXB' },
    { sku: 'BRK-ROT-PRADO', part: '09.A905.11', oem: '43512-60151', name: 'Front Brake Disc Rotor — Prado 150', brand: 'Brembo', cat: 'BRK', make: 'Toyota', model: 'Prado 150 / FJ', year: '2010–2024', buy: 165, sell: 275, rop: 55, ss: 24, moq: 36, lt: 24, demand: 3.1, cv: 0.19, abc: 'A', xyz: 'X', fsn: 'F', sup: 'SUP-BREMB', ageDays: 22, qty: 140, wh: 'WH-DXB' },
    { sku: 'BRK-PAD-CAMRY', part: 'P83166N', oem: '04465-06170', name: 'Front Ceramic Brake Pads — Camry XV70', brand: 'Brembo', cat: 'BRK', make: 'Toyota', model: 'Camry XV70', year: '2018–2025', buy: 92, sell: 165, rop: 90, ss: 40, moq: 60, lt: 18, demand: 6.4, cv: 0.15, abc: 'A', xyz: 'X', fsn: 'F', sup: 'SUP-BREMB', ageDays: 14, qty: 240, wh: 'WH-DXB' },
    { sku: 'BRK-PAD-CIVIC', part: 'BP-2819', oem: '45022-TBA-A01', name: 'Low-Dust Brake Pad Set — Honda Civic', brand: 'Bosch', cat: 'BRK', make: 'Honda', model: 'Civic FC/FE', year: '2016–2025', buy: 76, sell: 138, rop: 45, ss: 20, moq: 40, lt: 18, demand: 2.8, cv: 0.22, abc: 'B', xyz: 'X', fsn: 'F', sup: 'SUP-BOSCH', ageDays: 36, qty: 95, wh: 'WH-SHJ' },
    { sku: 'BRK-SNS-MBGLE', part: 'WS-4410', oem: 'A1695401617', name: 'Brake Pad Wear Sensor — Mercedes GLE/S', brand: 'Bosch', cat: 'BRK', make: 'Mercedes-Benz', model: 'GLE / S-Class', year: '2016–2024', buy: 22, sell: 48, rop: 60, ss: 25, moq: 50, lt: 16, demand: 3.5, cv: 0.25, abc: 'C', xyz: 'X', fsn: 'F', sup: 'SUP-BOSCH', ageDays: 29, qty: 180, wh: 'WH-DXB' },
    { sku: 'BRK-MST-PATRL', part: 'BMC-902', oem: '46010-1LB0A', name: 'Brake Master Cylinder — Patrol Y62', brand: 'AISIN', cat: 'BRK', make: 'Nissan', model: 'Patrol Y62', year: '2011–2024', buy: 340, sell: 560, rop: 12, ss: 5, moq: 8, lt: 27, demand: 0.5, cv: 0.44, abc: 'B', xyz: 'Y', fsn: 'S', sup: 'SUP-AISIN', ageDays: 88, qty: 24, wh: 'WH-AUH' },
    { sku: 'BRK-ROT-RRSP', part: '09.C882.11', oem: 'LR033302', name: 'Rear Drilled Brake Rotor — Range Rover Sport', brand: 'Brembo', cat: 'BRK', make: 'Land Rover', model: 'Range Rover Sport', year: '2014–2022', buy: 390, sell: 645, rop: 14, ss: 6, moq: 10, lt: 24, demand: 0.7, cv: 0.36, abc: 'A', xyz: 'Y', fsn: 'S', sup: 'SUP-BREMB', ageDays: 62, qty: 28, wh: 'WH-DXB' },
    { sku: 'BRK-DRUM-HILUX', part: 'BD-5512', oem: '42431-0K240', name: 'Rear Brake Drum — Toyota Hilux Revo', brand: 'Delphi', cat: 'BRK', make: 'Toyota', model: 'Hilux Revo', year: '2016–2025', buy: 128, sell: 215, rop: 30, ss: 12, moq: 24, lt: 15, demand: 1.9, cv: 0.28, abc: 'B', xyz: 'Y', fsn: 'F', sup: 'SUP-DELPH', ageDays: 41, qty: 76, wh: 'WH-RAK' },
    { sku: 'FLT-OIL-PATRL', part: 'W-67/80', oem: '15208-9E01A', name: 'Spin-On Oil Filter — Nissan Patrol/Altima', brand: 'Mann+Hummel', cat: 'FLT', make: 'Nissan', model: 'Patrol / Altima / X-Trail', year: '2012–2025', buy: 12.5, sell: 28, rop: 280, ss: 140, moq: 200, lt: 16, demand: 19.2, cv: 0.11, abc: 'A', xyz: 'X', fsn: 'F', sup: 'SUP-MANN', ageDays: 19, qty: 920, wh: 'WH-DXB' },
    { sku: 'FLT-OIL-BMWN55', part: 'HU-816X', oem: '11427566327', name: 'Cartridge Oil Filter — BMW 3.0L N55/N54', brand: 'Mann+Hummel', cat: 'FLT', make: 'BMW', model: '335i / X5 / X6', year: '2010–2020', buy: 24, sell: 52, rop: 80, ss: 35, moq: 60, lt: 16, demand: 4.5, cv: 0.18, abc: 'B', xyz: 'X', fsn: 'F', sup: 'SUP-MANN', ageDays: 24, qty: 190, wh: 'WH-AUH' },
    { sku: 'FLT-AIR-LC300', part: 'LX-4910', oem: '17801-51020', name: 'Heavy-Duty Desert Air Filter — Land Cruiser', brand: 'Mahle', cat: 'FLT', make: 'Toyota', model: 'LC200 / LC300', year: '2014–2025', buy: 48, sell: 98, rop: 95, ss: 45, moq: 80, lt: 16, demand: 5.8, cv: 0.16, abc: 'A', xyz: 'X', fsn: 'F', sup: 'SUP-MAHLE', ageDays: 17, qty: 260, wh: 'WH-DXB' },
    { sku: 'FLT-FUL-HILUX', part: 'KL-911', oem: '23390-0L070', name: 'Diesel Fuel Filter Element — Hilux/Prado', brand: 'Mahle', cat: 'FLT', make: 'Toyota', model: 'Hilux / Prado D-4D', year: '2015–2025', buy: 31, sell: 68, rop: 110, ss: 50, moq: 100, lt: 16, demand: 6.2, cv: 0.21, abc: 'B', xyz: 'X', fsn: 'F', sup: 'SUP-MAHLE', ageDays: 28, qty: 210, wh: 'WH-RAK' },
    { sku: 'FLT-CAB-PATRL', part: 'CUK-2442', oem: '27277-1LB0A', name: 'Active Carbon Cabin Filter — Patrol Y62', brand: 'Mann+Hummel', cat: 'FLT', make: 'Nissan', model: 'Patrol Y62 / Armada', year: '2012–2025', buy: 29, sell: 64, rop: 90, ss: 40, moq: 80, lt: 16, demand: 5.1, cv: 0.23, abc: 'C', xyz: 'X', fsn: 'F', sup: 'SUP-MANN', ageDays: 34, qty: 230, wh: 'WH-DXB' },
    { sku: 'FLT-TRN-ZF8HP', part: '1087-298-247', oem: '24118612901', name: 'ZF 8HP Transmission Pan & Filter Kit', brand: 'ZF', cat: 'FLT', make: 'BMW / Audi / JLR', model: '8HP45 / 8HP50 / 8HP70', year: '2012–2024', buy: 265, sell: 445, rop: 24, ss: 10, moq: 16, lt: 20, demand: 1.4, cv: 0.29, abc: 'A', xyz: 'Y', fsn: 'F', sup: 'SUP-ZF', ageDays: 31, qty: 58, wh: 'WH-DXB' },
    { sku: 'FLT-OIL-HYUND', part: 'OP-617', oem: '26300-35505', name: 'Oil Filter — Hyundai/Kia Sonata/Sportage', brand: 'Mahle', cat: 'FLT', make: 'Hyundai / Kia', model: 'Sonata / Elantra / Sportage', year: '2015–2025', buy: 10.5, sell: 24, rop: 180, ss: 90, moq: 150, lt: 16, demand: 12.4, cv: 0.14, abc: 'B', xyz: 'X', fsn: 'F', sup: 'SUP-MAHLE', ageDays: 16, qty: 540, wh: 'WH-SHJ' },
    { sku: 'FLT-AIR-PORSCH', part: 'C-36011', oem: '95811013010', name: 'Dual Engine Air Filter — Cayenne 958', brand: 'Mann+Hummel', cat: 'FLT', make: 'Porsche', model: 'Cayenne / Touareg', year: '2011–2018', buy: 74, sell: 145, rop: 10, ss: 4, moq: 8, lt: 16, demand: 0.12, cv: 0.94, abc: 'C', xyz: 'Z', fsn: 'N', sup: 'SUP-MANN', ageDays: 392, qty: 26, wh: 'WH-DXB' },
    { sku: 'ENG-SPK-NGK8', part: 'LFR6AIX-11', oem: '22401-5M015', name: 'Iridium IX Spark Plug — Nissan VQ/VK', brand: 'NGK', cat: 'ENG', make: 'Nissan', model: 'Patrol / Altima / 370Z', year: '2010–2024', buy: 22, sell: 46, rop: 200, ss: 90, moq: 160, lt: 14, demand: 11.5, cv: 0.17, abc: 'A', xyz: 'X', fsn: 'F', sup: 'SUP-NGK', ageDays: 21, qty: 480, wh: 'WH-DXB' },
    { sku: 'ENG-TIM-VW20', part: 'CT1139K2', oem: '06K109158AD', name: 'Timing Belt & Water Pump Kit — VW/Audi 2.0T', brand: 'Continental', cat: 'ENG', make: 'VW / Audi', model: 'Golf GTI / A4 / Q5', year: '2014–2023', buy: 310, sell: 520, rop: 18, ss: 8, moq: 12, lt: 19, demand: 0.9, cv: 0.34, abc: 'B', xyz: 'Y', fsn: 'F', sup: 'SUP-CONTI', ageDays: 47, qty: 38, wh: 'WH-DXB' },
    { sku: 'ENG-WTP-TOY57', part: 'WPT-190', oem: '16100-39466', name: 'Mechanical Water Pump — Land Cruiser 5.7L', brand: 'AISIN', cat: 'ENG', make: 'Toyota', model: 'Land Cruiser / Tundra', year: '2008–2021', buy: 195, sell: 335, rop: 28, ss: 12, moq: 20, lt: 27, demand: 1.5, cv: 0.27, abc: 'A', xyz: 'Y', fsn: 'F', sup: 'SUP-AISIN', ageDays: 55, qty: 62, wh: 'WH-DXB' },
    { sku: 'ENG-BLT-GATES', part: '7PK2280', oem: '90916-02692', name: 'Serpentine Micro-V Drive Belt — GCC Spec', brand: 'Gates', cat: 'ENG', make: 'Toyota / Lexus', model: 'Prado / GX460', year: '2010–2024', buy: 52, sell: 105, rop: 65, ss: 30, moq: 50, lt: 17, demand: 3.4, cv: 0.20, abc: 'C', xyz: 'X', fsn: 'F', sup: 'SUP-GATES', ageDays: 39, qty: 135, wh: 'WH-ALN' },
    { sku: 'ENG-COIL-CAMRY', part: 'UF-487', oem: '90919-02255', name: 'Direct Ignition Coil Pack — Toyota 2GR-FE', brand: 'Denso', cat: 'ENG', make: 'Toyota / Lexus', model: 'Camry / ES350 / RX350', year: '2008–2023', buy: 98, sell: 178, rop: 45, ss: 20, moq: 36, lt: 28, demand: 2.3, cv: 0.24, abc: 'B', xyz: 'X', fsn: 'F', sup: 'SUP-DENSO', ageDays: 32, qty: 112, wh: 'WH-DXB' },
    { sku: 'ENG-INJ-MERC', part: 'FJ-1189', oem: 'A2760700295', name: 'GDI High-Pressure Fuel Injector — MB V6', brand: 'Bosch', cat: 'ENG', make: 'Mercedes-Benz', model: 'E350 / GLE350 M276', year: '2013–2020', buy: 410, sell: 685, rop: 16, ss: 7, moq: 12, lt: 18, demand: 0.7, cv: 0.43, abc: 'A', xyz: 'Y', fsn: 'S', sup: 'SUP-BOSCH', ageDays: 108, qty: 10, wh: 'WH-DXB' },
    { sku: 'ENG-GSK-PATRL', part: 'HS-5519', oem: '11044-1LB0A', name: 'Multi-Layer Head Gasket Kit — Patrol VK56', brand: 'Mahle', cat: 'ENG', make: 'Nissan', model: 'Patrol Y62 5.6L', year: '2010–2024', buy: 320, sell: 545, rop: 10, ss: 4, moq: 6, lt: 16, demand: 0.35, cv: 0.56, abc: 'B', xyz: 'Z', fsn: 'S', sup: 'SUP-MAHLE', ageDays: 142, qty: 19, wh: 'WH-AUH' },
    { sku: 'ENG-BLT-KIT2', part: 'K01T318', oem: '13568-39016', name: 'Cam Timing Belt Tensioner Kit — Mitsubishi', brand: 'Gates', cat: 'ENG', make: 'Mitsubishi', model: 'Pajero 3.5 / 3.8', year: '2009–2021', buy: 148, sell: 255, rop: 20, ss: 9, moq: 16, lt: 17, demand: 0.9, cv: 0.31, abc: 'C', xyz: 'Y', fsn: 'S', sup: 'SUP-GATES', ageDays: 74, qty: 44, wh: 'WH-SHJ' },
    { sku: 'SUS-SHK-LC200', part: '24-186728', oem: '48510-60140', name: 'Bilstein B6 Monotube Shock — Land Cruiser', brand: 'Bilstein', cat: 'SUS', make: 'Toyota', model: 'LC200 / LX570', year: '2008–2021', buy: 420, sell: 695, rop: 24, ss: 10, moq: 16, lt: 23, demand: 1.4, cv: 0.28, abc: 'A', xyz: 'Y', fsn: 'F', sup: 'SUP-BILST', ageDays: 26, qty: 56, wh: 'WH-DXB' },
    { sku: 'SUS-SHK-PATRL', part: '349228', oem: '56210-1LB0A', name: 'Rear Excel-G Gas Shock — Nissan Patrol', brand: 'KYB', cat: 'SUS', make: 'Nissan', model: 'Patrol Y62', year: '2010–2024', buy: 132, sell: 228, rop: 48, ss: 20, moq: 32, lt: 25, demand: 2.6, cv: 0.24, abc: 'B', xyz: 'X', fsn: 'F', sup: 'SUP-KYB', ageDays: 37, qty: 118, wh: 'WH-DXB' },
    { sku: 'SUS-BRG-TOY01', part: 'VKBA-6872', oem: '43570-60011', name: 'Front Wheel Hub Bearing — LC200 / Prado', brand: 'KYB', cat: 'SUS', make: 'Toyota', model: 'Land Cruiser / Prado', year: '2010–2024', buy: 215, sell: 365, rop: 30, ss: 14, moq: 24, lt: 25, demand: 1.8, cv: 0.26, abc: 'A', xyz: 'Y', fsn: 'F', sup: 'SUP-KYB', ageDays: 42, qty: 72, wh: 'WH-DXB' },
    { sku: 'SUS-ARM-BMWX5', part: 'ZF-38122', oem: '31126855741', name: 'Front Thrust Control Arm — BMW X5 F15', brand: 'ZF', cat: 'SUS', make: 'BMW', model: 'X5 F15 / X6 F16', year: '2014–2019', buy: 285, sell: 475, rop: 16, ss: 7, moq: 12, lt: 20, demand: 0.8, cv: 0.37, abc: 'B', xyz: 'Y', fsn: 'S', sup: 'SUP-ZF', ageDays: 68, qty: 32, wh: 'WH-AUH' },
    { sku: 'SUS-TIE-FORD', part: 'TA-3112', oem: 'FL3Z-3280-A', name: 'Inner & Outer Tie Rod Set — Ford F-150', brand: 'Delphi', cat: 'SUS', make: 'Ford', model: 'F-150 / Raptor', year: '2015–2023', buy: 118, sell: 205, rop: 22, ss: 10, moq: 16, lt: 15, demand: 1.1, cv: 0.33, abc: 'C', xyz: 'Y', fsn: 'F', sup: 'SUP-DELPH', ageDays: 51, qty: 48, wh: 'WH-RAK' },
    { sku: 'SUS-BUSH-JEEP', part: 'SB-904', oem: '68029914AA', name: 'Rear Subframe Bushing Kit — Grand Cherokee', brand: 'Monroe', cat: 'SUS', make: 'Jeep', model: 'Grand Cherokee WK2', year: '2011–2021', buy: 145, sell: 260, rop: 14, ss: 6, moq: 10, lt: 21, demand: 0.25, cv: 0.78, abc: 'C', xyz: 'Z', fsn: 'N', sup: 'SUP-MONRO', ageDays: 245, qty: 24, wh: 'WH-DXB' },
    { sku: 'SUS-STR-RRSP', part: 'AS-2811', oem: 'LR052866', name: 'Air Suspension Strut — Range Rover L405', brand: 'Bilstein', cat: 'SUS', make: 'Land Rover', model: 'Range Rover L405', year: '2013–2021', buy: 1420, sell: 2290, rop: 6, ss: 3, moq: 4, lt: 23, demand: 0.3, cv: 0.52, abc: 'A', xyz: 'Z', fsn: 'S', sup: 'SUP-BILST', ageDays: 94, qty: 5, wh: 'WH-DXB' },
    { sku: 'SUS-LINK-HOND', part: 'SL-4410', oem: '51320-TVA-A01', name: 'Front Sway Bar End Link — Honda Accord', brand: 'KYB', cat: 'SUS', make: 'Honda', model: 'Accord CV', year: '2018–2024', buy: 38, sell: 78, rop: 40, ss: 18, moq: 30, lt: 25, demand: 2.2, cv: 0.27, abc: 'C', xyz: 'Y', fsn: 'F', sup: 'SUP-KYB', ageDays: 33, qty: 92, wh: 'WH-ALN' },
    { sku: 'ELC-ALT-LC200', part: '210-0745', oem: '27060-50360', name: '180A OEM Alternator — Land Cruiser V8', brand: 'Denso', cat: 'ELC', make: 'Toyota', model: 'LC200 / LX570', year: '2008–2021', buy: 685, sell: 1120, rop: 12, ss: 5, moq: 8, lt: 28, demand: 0.6, cv: 0.34, abc: 'A', xyz: 'Y', fsn: 'S', sup: 'SUP-DENSO', ageDays: 44, qty: 22, wh: 'WH-DXB' },
    { sku: 'ELC-STR-PATRL', part: '438-112', oem: '23300-1LB0A', name: 'High-Torque Starter Motor — Patrol Y62', brand: 'Valeo', cat: 'ELC', make: 'Nissan', model: 'Patrol Y62 5.6L', year: '2010–2024', buy: 495, sell: 830, rop: 14, ss: 6, moq: 10, lt: 22, demand: 0.7, cv: 0.39, abc: 'B', xyz: 'Y', fsn: 'S', sup: 'SUP-VALEO', ageDays: 58, qty: 28, wh: 'WH-DXB' },
    { sku: 'ELC-HDL-MBGLC', part: 'VL-047412', oem: 'A2539067101', name: 'LED Multibeam Headlight LH — Mercedes GLC', brand: 'Valeo', cat: 'ELC', make: 'Mercedes-Benz', model: 'GLC X253', year: '2019–2023', buy: 1980, sell: 3150, rop: 4, ss: 2, moq: 4, lt: 22, demand: 0.2, cv: 0.68, abc: 'A', xyz: 'Z', fsn: 'S', sup: 'SUP-VALEO', ageDays: 115, qty: 9, wh: 'WH-DXB' },
    { sku: 'ELC-SNS-MAF', part: 'DMA-0114', oem: '22204-31020', name: 'Mass Air Flow Sensor — Toyota/Lexus V6', brand: 'Denso', cat: 'ELC', make: 'Toyota / Lexus', model: 'Camry / Prado / RX', year: '2012–2024', buy: 145, sell: 255, rop: 30, ss: 14, moq: 24, lt: 28, demand: 1.6, cv: 0.26, abc: 'B', xyz: 'Y', fsn: 'F', sup: 'SUP-DENSO', ageDays: 29, qty: 68, wh: 'WH-DXB' },
    { sku: 'ELC-SNS-O2', part: '234-9051', oem: '89467-06130', name: 'Air/Fuel Ratio Oxygen Sensor — Denso', brand: 'Denso', cat: 'ELC', make: 'Toyota', model: 'Camry / RAV4 / Highlander', year: '2013–2023', buy: 175, sell: 310, rop: 25, ss: 12, moq: 20, lt: 28, demand: 1.4, cv: 0.30, abc: 'B', xyz: 'Y', fsn: 'F', sup: 'SUP-DENSO', ageDays: 49, qty: 54, wh: 'WH-SHJ' },
    { sku: 'ELC-BAT-AGM95', part: 'S5A13', oem: '000915105CE', name: 'AGM 95Ah Start-Stop Battery — Euro Spec', brand: 'Bosch', cat: 'ELC', make: 'BMW / MB / Audi', model: 'Multi-Model Euro', year: '2014–2025', buy: 420, sell: 690, rop: 40, ss: 18, moq: 30, lt: 18, demand: 3.1, cv: 0.21, abc: 'A', xyz: 'X', fsn: 'F', sup: 'SUP-BOSCH', ageDays: 12, qty: 96, wh: 'WH-DXB' },
    { sku: 'ELC-CLU-KIA', part: 'CS-7710', oem: '41421-39260', name: 'Crankshaft Position Sensor — Hyundai/Kia', brand: 'Delphi', cat: 'ELC', make: 'Hyundai / Kia', model: 'Elantra / Cerato', year: '2014–2022', buy: 44, sell: 92, rop: 35, ss: 15, moq: 25, lt: 15, demand: 1.8, cv: 0.31, abc: 'C', xyz: 'Y', fsn: 'F', sup: 'SUP-DELPH', ageDays: 38, qty: 84, wh: 'WH-RAK' },
    { sku: 'ELC-MOD-AUDI', part: 'CM-2099', oem: '8K0907063DH', name: 'Body Control Comfort Module — Audi A4 B8', brand: 'Continental', cat: 'ELC', make: 'Audi', model: 'A4 / A5 B8', year: '2009–2016', buy: 640, sell: 1090, rop: 4, ss: 2, moq: 4, lt: 19, demand: 0.05, cv: 1.32, abc: 'C', xyz: 'Z', fsn: 'N', sup: 'SUP-CONTI', ageDays: 448, qty: 11, wh: 'WH-DXB' },
    { sku: 'COL-CMP-LC200', part: 'DCP-50120', oem: '88320-60A40', name: 'Rear/Front A/C Compressor — Land Cruiser GCC', brand: 'Denso', cat: 'COL', make: 'Toyota', model: 'LC200 / LX570', year: '2010–2022', buy: 1080, sell: 1750, rop: 16, ss: 7, moq: 10, lt: 28, demand: 1.2, cv: 0.49, abc: 'A', xyz: 'Y', fsn: 'F', sup: 'SUP-DENSO', ageDays: 23, qty: 38, wh: 'WH-DXB' },
    { sku: 'COL-CMP-PATRL', part: 'VL-813199', oem: '92600-1LB0A', name: 'Heavy-Duty A/C Compressor — Patrol Y62', brand: 'Valeo', cat: 'COL', make: 'Nissan', model: 'Patrol Y62', year: '2010–2024', buy: 920, sell: 1490, rop: 14, ss: 6, moq: 10, lt: 22, demand: 1.1, cv: 0.46, abc: 'A', xyz: 'Y', fsn: 'F', sup: 'SUP-VALEO', ageDays: 31, qty: 34, wh: 'WH-DXB' },
    { sku: 'COL-CND-CAMRY', part: '477-0881', oem: '88460-06230', name: 'Parallel-Flow A/C Condenser — Camry XV70', brand: 'Denso', cat: 'COL', make: 'Toyota', model: 'Camry XV70', year: '2018–2025', buy: 245, sell: 420, rop: 22, ss: 10, moq: 16, lt: 28, demand: 1.3, cv: 0.44, abc: 'B', xyz: 'Y', fsn: 'F', sup: 'SUP-DENSO', ageDays: 40, qty: 52, wh: 'WH-AUH' },
    { sku: 'COL-RAD-BMWX5', part: 'CR-1645', oem: '17117600537', name: 'Engine Radiator Core — BMW X5/X6', brand: 'Mahle', cat: 'COL', make: 'BMW', model: 'X5 F15 / X6 F16', year: '2014–2019', buy: 510, sell: 845, rop: 10, ss: 4, moq: 8, lt: 16, demand: 0.5, cv: 0.42, abc: 'B', xyz: 'Y', fsn: 'S', sup: 'SUP-MAHLE', ageDays: 79, qty: 21, wh: 'WH-DXB' },
    { sku: 'COL-THM-MERC', part: 'TM-41103', oem: 'A2742000715', name: 'Electronic Thermostat Housing — Mercedes M274', brand: 'Mahle', cat: 'COL', make: 'Mercedes-Benz', model: 'C300 / GLC / E300', year: '2015–2023', buy: 195, sell: 340, rop: 24, ss: 10, moq: 18, lt: 16, demand: 1.5, cv: 0.32, abc: 'B', xyz: 'Y', fsn: 'F', sup: 'SUP-MAHLE', ageDays: 27, qty: 46, wh: 'WH-DXB' },
    { sku: 'COL-FAN-FORD', part: 'CF-7201', oem: 'FL3Z-8C607-A', name: 'Dual Electric Radiator Fan Assembly — F-150', brand: 'Valeo', cat: 'COL', make: 'Ford', model: 'F-150 / Expedition', year: '2015–2022', buy: 385, sell: 640, rop: 12, ss: 5, moq: 8, lt: 22, demand: 0.6, cv: 0.39, abc: 'B', xyz: 'Y', fsn: 'S', sup: 'SUP-VALEO', ageDays: 63, qty: 25, wh: 'WH-RAK' },
    { sku: 'COL-BLW-TOY', part: 'BM-1102', oem: '87103-60330', name: 'HVAC Cabin Blower Motor — Land Cruiser', brand: 'Denso', cat: 'COL', make: 'Toyota', model: 'LC200 / Prado', year: '2010–2024', buy: 168, sell: 295, rop: 26, ss: 12, moq: 20, lt: 28, demand: 1.4, cv: 0.35, abc: 'C', xyz: 'Y', fsn: 'F', sup: 'SUP-DENSO', ageDays: 46, qty: 64, wh: 'WH-ALN' },
    { sku: 'COL-HOSE-JLR', part: 'GH-3309', oem: 'LR049990', name: 'Upper Coolant Silicone Hose — Range Rover', brand: 'Gates', cat: 'COL', make: 'Land Rover', model: 'Range Rover Sport', year: '2014–2021', buy: 112, sell: 215, rop: 16, ss: 7, moq: 12, lt: 17, demand: 0.14, cv: 0.89, abc: 'C', xyz: 'Z', fsn: 'N', sup: 'SUP-GATES', ageDays: 378, qty: 18, wh: 'WH-DXB' },
  ];

  const existingProds = await db.select().from(products).where(eq(products.organizationId, organizationId));
  const prodBySku = new Map(existingProds.map((p) => [p.skuCode, p]));
  const missingSkuSpecs = skuSpecs.filter((s) => !prodBySku.has(s.sku));

  let skusAdded = 0;
  if (missingSkuSpecs.length > 0) {
    const inserted = await db
      .insert(products)
      .values(
        missingSkuSpecs.map((s) => ({
          organizationId,
          skuCode: s.sku,
          partNumber: s.part,
          oemPartNumber: s.oem,
          name: s.name,
          brand: s.brand,
          categoryId: catByCode.get(s.cat) ?? null,
          vehicleMake: s.make,
          vehicleModel: s.model,
          modelYear: s.year,
          purchasePrice: round4(s.buy),
          landedCost: round4(s.buy * 1.1),
          standardCost: round4(s.buy * 1.09),
          sellingPrice: round4(s.sell),
          minSellingPrice: round4(s.sell * 0.85),
          reorderLevel: round4(s.rop),
          safetyStock: round4(s.ss),
          maxStock: round4(s.rop * 4),
          moq: round4(s.moq),
          leadTimeDays: s.lt,
          avgDailyDemand: round4(s.demand),
          demandCv: round4(s.cv),
          abcClass: s.abc,
          xyzClass: s.xyz,
          fsnClass: s.fsn,
          isDemo: true,
        })),
      )
      .returning();
    for (const p of inserted) prodBySku.set(p.skuCode, p);
    skusAdded = inserted.length;

    const psRows = missingSkuSpecs
      .map((s) => {
        const p = prodBySku.get(s.sku);
        const sup = supByCode.get(s.sup);
        if (!p || !sup) return null;
        return {
          productId: p.id,
          supplierId: sup.id,
          supplierSku: s.part,
          unitCost: round4(s.buy),
          leadTimeDays: s.lt,
          moq: round4(s.moq),
          isPreferred: true,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    if (psRows.length > 0) await db.insert(productSuppliers).values(psRows);
  }

  // 5. Post Multi-Layer FIFO Inward Movements (skip already-posted references, parallelize by SKU)
  const existingTxRefs = await db
    .select({ ref: inventoryTransactions.referenceNumber })
    .from(inventoryTransactions)
    .where(eq(inventoryTransactions.organizationId, organizationId));
  const postedRefs = new Set(existingTxRefs.map((r) => r.ref));

  let inwardCount = 0;
  const inwardJobs = skuSpecs.map((s, i) => ({ s, i })).filter(({ i }) => {
    const opnRef = `OPN-BIG-${String(i + 1).padStart(3, '0')}`;
    const grnRef = `GRN-BIG-${String(i + 1).padStart(3, '0')}`;
    return !postedRefs.has(opnRef) || !postedRefs.has(grnRef);
  });

  await runWithConcurrency(inwardJobs, 6, async ({ s, i }) => {
    const prod = prodBySku.get(s.sku)!;
    const wh = whByCode.get(s.wh) ?? whDxb;
    const opnRef = `OPN-BIG-${String(i + 1).padStart(3, '0')}`;
    const grnRef = `GRN-BIG-${String(i + 1).padStart(3, '0')}`;
    const layer1Qty = Math.max(1, Math.round(s.qty * 0.55));
    const layer2Qty = s.qty - layer1Qty;

    if (!postedRefs.has(opnRef)) {
      await postInward({
        organizationId,
        productId: prod.id,
        warehouseId: wh.id,
        movementType: 'OPENING_STOCK',
        quantity: layer1Qty,
        unitPurchaseCost: s.buy * 0.96,
        freightCostPerUnit: s.buy * 0.05,
        customsCostPerUnit: s.buy * 0.04,
        sourceDocType: 'OPENING',
        referenceNumber: opnRef,
        transactionDate: daysAgo(s.ageDays + 15),
        userId,
        isDemo: true,
        notes: 'Historical baseline opening layer (Big Demo)',
      });
      inwardCount++;
    }
    if (layer2Qty > 0 && !postedRefs.has(grnRef)) {
      await postInward({
        organizationId,
        productId: prod.id,
        warehouseId: wh.id,
        movementType: 'GRN',
        quantity: layer2Qty,
        unitPurchaseCost: s.buy * 1.02,
        freightCostPerUnit: s.buy * 0.055,
        customsCostPerUnit: s.buy * 0.04,
        sourceDocType: 'GRN',
        referenceNumber: grnRef,
        transactionDate: daysAgo(Math.max(4, s.ageDays - 6)),
        userId,
        isDemo: true,
        notes: 'Subsequent import replenishment layer (Big Demo)',
      });
      inwardCount++;
    }
  });

  // 6. Execute 14 Linked Warehouse Transfers (grouped by SKU for lock safety + speed!)
  const existingTransfers = await db
    .select({ transferNumber: stockTransfers.transferNumber })
    .from(stockTransfers)
    .where(eq(stockTransfers.organizationId, organizationId));
  const doneTransfers = new Set(existingTransfers.map((t) => t.transferNumber));

  const transferPlan: Array<[string, typeof whDxb, typeof whDxb, number, string]> = [
    ['BRK-ROT-PRADO', whDxb, whAuh, 28, 'TRF-BIG-001'],
    ['BRK-PAD-CAMRY', whDxb, whShj, 55, 'TRF-BIG-002'],
    ['BRK-PAD-CAMRY', whDxb, whAln, 35, 'TRF-BIG-003'],
    ['FLT-OIL-PATRL', whDxb, whAuh, 180, 'TRF-BIG-004'],
    ['FLT-OIL-PATRL', whDxb, whRak, 150, 'TRF-BIG-005'],
    ['FLT-OIL-PATRL', whDxb, whShj, 120, 'TRF-BIG-006'],
    ['FLT-AIR-LC300', whDxb, whAln, 45, 'TRF-BIG-007'],
    ['FLT-AIR-LC300', whDxb, whRak, 40, 'TRF-BIG-008'],
    ['ENG-SPK-NGK8', whDxb, whShj, 80, 'TRF-BIG-009'],
    ['ENG-SPK-NGK8', whDxb, whAuh, 70, 'TRF-BIG-010'],
    ['SUS-SHK-LC200', whDxb, whAln, 14, 'TRF-BIG-011'],
    ['SUS-SHK-PATRL', whDxb, whRak, 26, 'TRF-BIG-012'],
    ['ELC-BAT-AGM95', whDxb, whAuh, 24, 'TRF-BIG-013'],
    ['COL-CMP-LC200', whDxb, whAln, 8, 'TRF-BIG-014'],
  ];

  const transfersBySku = new Map<string, typeof transferPlan>();
  for (const t of transferPlan) {
    if (doneTransfers.has(t[4])) continue;
    const arr = transfersBySku.get(t[0]) ?? [];
    arr.push(t);
    transfersBySku.set(t[0], arr);
  }

  let transfersPosted = 0;
  await runWithConcurrency(Array.from(transfersBySku.values()), 6, async (skuTransfers) => {
    for (const [sku, fromWh, toWh, qty, ref] of skuTransfers) {
      const prod = prodBySku.get(sku)!;
      await transferStock({
        organizationId,
        productId: prod.id,
        sourceWarehouseId: fromWh.id,
        destWarehouseId: toWh.id,
        quantity: qty,
        referenceNumber: ref,
        notes: `Inter-branch balancing ${fromWh.code} → ${toWh.code}`,
        userId,
        isDemo: true,
      });
      transfersPosted++;
    }
  });

  // 7. 22 Sales Orders with real FIFO Dispatches, Invoices, Payments & Reservations (grouped by SKU!)
  const existingOrders = await db
    .select({ orderNumber: salesOrders.orderNumber })
    .from(salesOrders)
    .where(eq(salesOrders.organizationId, organizationId));
  const doneOrders = new Set(existingOrders.map((o) => o.orderNumber));

  const salesDefs: Array<{ i: number; sku: string; qty: number; wh: string; status: 'DISPATCHED' | 'RESERVED'; days: number; paidMode: 'PAID' | 'PARTIAL' | 'UNPAID' | 'OVERDUE' }> = [
    { i: 0, sku: 'BRK-PAD-CAMRY', qty: 40, wh: 'WH-DXB', status: 'DISPATCHED', days: 42, paidMode: 'PAID' },
    { i: 1, sku: 'FLT-OIL-PATRL', qty: 120, wh: 'WH-DXB', status: 'DISPATCHED', days: 38, paidMode: 'PAID' },
    { i: 2, sku: 'ENG-SPK-NGK8', qty: 64, wh: 'WH-DXB', status: 'DISPATCHED', days: 35, paidMode: 'OVERDUE' },
    { i: 3, sku: 'FLT-AIR-LC300', qty: 32, wh: 'WH-DXB', status: 'DISPATCHED', days: 31, paidMode: 'PAID' },
    { i: 4, sku: 'BRK-ROT-PRADO', qty: 22, wh: 'WH-DXB', status: 'DISPATCHED', days: 28, paidMode: 'PARTIAL' },
    { i: 5, sku: 'SUS-SHK-LC200', qty: 10, wh: 'WH-DXB', status: 'DISPATCHED', days: 25, paidMode: 'PAID' },
    { i: 6, sku: 'ELC-BAT-AGM95', qty: 18, wh: 'WH-DXB', status: 'DISPATCHED', days: 22, paidMode: 'OVERDUE' },
    { i: 7, sku: 'COL-CMP-LC200', qty: 6, wh: 'WH-DXB', status: 'DISPATCHED', days: 20, paidMode: 'PAID' },
    { i: 8, sku: 'FLT-TRN-ZF8HP', qty: 12, wh: 'WH-DXB', status: 'DISPATCHED', days: 18, paidMode: 'PARTIAL' },
    { i: 9, sku: 'ENG-WTP-TOY57', qty: 14, wh: 'WH-DXB', status: 'DISPATCHED', days: 16, paidMode: 'PAID' },
    { i: 10, sku: 'BRK-ROT-RRSP', qty: 6, wh: 'WH-DXB', status: 'DISPATCHED', days: 14, paidMode: 'UNPAID' },
    { i: 11, sku: 'ENG-COIL-CAMRY', qty: 24, wh: 'WH-DXB', status: 'DISPATCHED', days: 12, paidMode: 'PAID' },
    { i: 12, sku: 'SUS-BRG-TOY01', qty: 16, wh: 'WH-DXB', status: 'DISPATCHED', days: 10, paidMode: 'PARTIAL' },
    { i: 13, sku: 'ELC-ALT-LC200', qty: 5, wh: 'WH-DXB', status: 'DISPATCHED', days: 8, paidMode: 'UNPAID' },
    { i: 14, sku: 'COL-CMP-PATRL', qty: 6, wh: 'WH-DXB', status: 'DISPATCHED', days: 6, paidMode: 'UNPAID' },
    { i: 15, sku: 'FLT-OIL-HYUND', qty: 110, wh: 'WH-SHJ', status: 'DISPATCHED', days: 5, paidMode: 'PAID' },
    { i: 16, sku: 'BRK-DRUM-HILUX', qty: 14, wh: 'WH-RAK', status: 'DISPATCHED', days: 4, paidMode: 'UNPAID' },
    { i: 17, sku: 'BRK-PAD-CAMRY', qty: 20, wh: 'WH-DXB', status: 'RESERVED', days: 2, paidMode: 'UNPAID' },
    { i: 18, sku: 'FLT-OIL-PATRL', qty: 60, wh: 'WH-DXB', status: 'RESERVED', days: 1, paidMode: 'UNPAID' },
    { i: 19, sku: 'COL-CMP-LC200', qty: 4, wh: 'WH-DXB', status: 'RESERVED', days: 1, paidMode: 'UNPAID' },
    { i: 20, sku: 'ELC-BAT-AGM95', qty: 12, wh: 'WH-DXB', status: 'RESERVED', days: 1, paidMode: 'UNPAID' },
    { i: 21, sku: 'SUS-SHK-PATRL', qty: 18, wh: 'WH-DXB', status: 'RESERVED', days: 0, paidMode: 'UNPAID' },
  ];

  const salesBySku = new Map<string, typeof salesDefs>();
  for (const sd of salesDefs) {
    const orderNumber = `SO-2026-${5100 + sd.i}`;
    if (doneOrders.has(orderNumber)) continue;
    const arr = salesBySku.get(sd.sku) ?? [];
    arr.push(sd);
    salesBySku.set(sd.sku, arr);
  }

  let salesOrdersPosted = 0;
  await runWithConcurrency(Array.from(salesBySku.values()), 6, async (skuOrders) => {
    for (const sd of skuOrders) {
      const prod = prodBySku.get(sd.sku)!;
      const cust = allCustomers[(sd.i * 3) % allCustomers.length];
      const wh = whByCode.get(sd.wh) ?? whDxb;
      const price = Number(prod.sellingPrice);
      const subtotal = price * sd.qty;
      const tax = subtotal * 0.05;
      const total = subtotal + tax;
      const orderNumber = `SO-2026-${5100 + sd.i}`;

      const [so] = await db
        .insert(salesOrders)
        .values({
          organizationId,
          orderNumber,
          customerId: cust.id,
          warehouseId: wh.id,
          orderDate: daysAgo(sd.days),
          subtotal: round2(subtotal),
          taxAmount: round2(tax),
          totalAmount: round2(total),
          status: sd.status,
          isDemo: true,
        })
        .returning();

      if (sd.status === 'DISPATCHED') {
        const out = await postOutward({
          organizationId,
          productId: prod.id,
          warehouseId: wh.id,
          movementType: 'SALES_DISPATCH',
          quantity: sd.qty,
          sourceDocType: 'SO',
          sourceDocId: String(so.id),
          referenceNumber: orderNumber,
          transactionDate: daysAgo(Math.max(0, sd.days - 1)),
          userId,
          isDemo: true,
        });
        await db.update(salesOrders).set({ totalCogs: round2(out.totalCogs) }).where(eq(salesOrders.id, so.id));
        await db.insert(salesOrderLines).values({
          salesOrderId: so.id,
          productId: prod.id,
          quantity: round4(sd.qty),
          dispatchedQty: round4(sd.qty),
          unitPrice: round4(price),
          lineTotal: round2(subtotal),
          lineCogs: round2(out.totalCogs),
        });

        const paidAmt = sd.paidMode === 'PAID' ? total : sd.paidMode === 'PARTIAL' ? total * 0.45 : 0;
        const dueDate = sd.paidMode === 'OVERDUE' ? daysAgo(12 + (sd.i % 15)) : daysFromNow(30 - Math.min(20, sd.days));
        const [inv] = await db
          .insert(invoices)
          .values({
            organizationId,
            invoiceNumber: `INV-2026-${8100 + sd.i}`,
            customerId: cust.id,
            salesOrderId: so.id,
            invoiceDate: daysAgo(sd.days),
            dueDate,
            totalAmount: round2(total),
            paidAmount: round2(paidAmt),
            balanceDue: round2(total - paidAmt),
            status: sd.paidMode,
            isDemo: true,
          })
          .returning();

        if (paidAmt > 0) {
          await db.insert(payments).values({
            organizationId,
            paymentNumber: `PAY-2026-${4100 + sd.i}`,
            invoiceId: inv.id,
            customerId: cust.id,
            paymentDate: daysAgo(Math.max(0, sd.days - 3)),
            amount: round2(paidAmt),
            method: sd.i % 2 === 0 ? 'BANK_TRANSFER' : 'CHEQUE',
            reference: `ENBD-${88000 + sd.i}`,
            createdBy: userId,
          });
        }
      } else {
        await db.insert(salesOrderLines).values({
          salesOrderId: so.id,
          productId: prod.id,
          quantity: round4(sd.qty),
          reservedQty: round4(sd.qty),
          unitPrice: round4(price),
          lineTotal: round2(subtotal),
        });
        await createReservation({
          organizationId,
          productId: prod.id,
          warehouseId: wh.id,
          quantity: sd.qty,
          sourceDocType: 'SALES_ORDER',
          sourceDocId: String(so.id),
          referenceNumber: orderNumber,
          userId,
        });
        await db.insert(pickingTasks).values({
          organizationId,
          pickNumber: `PCK-BIG-${900 + sd.i}`,
          waveNumber: `WAVE-${wh.code}-${25 + (sd.i % 3)}`,
          salesOrderId: so.id,
          warehouseId: wh.id,
          productId: prod.id,
          binCode: sd.i % 2 === 0 ? 'A-R1-S1-01' : 'B-R3-S1-01',
          strategy: 'FIFO',
          quantity: round4(sd.qty),
          status: sd.i % 3 === 0 ? 'PACKED' : sd.i % 2 === 0 ? 'IN_PROGRESS' : 'PENDING',
          assignedTo: ['Rashid K.', 'Saeed M.', 'Bilal A.', 'Omar H.'][sd.i % 4],
        });
      }
      salesOrdersPosted++;
    }
  });

  // 8. 14 Purchase Orders + GRNs + QC + 3-way supplier invoices (BULK batched!)
  const existingPos = await db
    .select({ id: purchaseOrders.id, poNumber: purchaseOrders.poNumber })
    .from(purchaseOrders)
    .where(eq(purchaseOrders.organizationId, organizationId));
  const poIdByNumber = new Map(existingPos.map((p) => [p.poNumber, p.id]));

  const poDefs = [
    { i: 0, sup: 'SUP-BREMB', sku: 'BRK-ROT-PRADO', qty: 60, status: 'RECEIVED', etaOffset: -12, varAmt: 0 },
    { i: 1, sup: 'SUP-MANN', sku: 'FLT-OIL-PATRL', qty: 400, status: 'RECEIVED', etaOffset: -8, varAmt: 0 },
    { i: 2, sup: 'SUP-NGK', sku: 'ENG-SPK-NGK8', qty: 240, status: 'RECEIVED', etaOffset: -6, varAmt: 420 },
    { i: 3, sup: 'SUP-ZF', sku: 'FLT-TRN-ZF8HP', qty: 24, status: 'PARTIAL_RECEIPT', etaOffset: 5, varAmt: 0 },
    { i: 4, sup: 'SUP-AISIN', sku: 'ENG-WTP-TOY57', qty: 30, status: 'SENT', etaOffset: 11, varAmt: 0 },
    { i: 5, sup: 'SUP-BILST', sku: 'SUS-STR-RRSP', qty: 8, status: 'SENT', etaOffset: -4, varAmt: 0 },
    { i: 6, sup: 'SUP-BOSCH', sku: 'ENG-INJ-MERC', qty: 20, status: 'APPROVED', etaOffset: 9, varAmt: 0 },
    { i: 7, sup: 'SUP-DENSO', sku: 'COL-CMP-LC200', qty: 18, status: 'SENT', etaOffset: -7, varAmt: 0 },
    { i: 8, sup: 'SUP-VALEO', sku: 'ELC-HDL-MBGLC', qty: 6, status: 'APPROVED', etaOffset: 14, varAmt: 0 },
    { i: 9, sup: 'SUP-CONTI', sku: 'ENG-TIM-VW20', qty: 20, status: 'PARTIAL_RECEIPT', etaOffset: 3, varAmt: 680 },
    { i: 10, sup: 'SUP-KYB', sku: 'SUS-SHK-PATRL', qty: 64, status: 'SENT', etaOffset: 12, varAmt: 0 },
    { i: 11, sup: 'SUP-GATES', sku: 'ENG-BLT-GATES', qty: 80, status: 'PENDING_APPROVAL', etaOffset: 18, varAmt: 0 },
    { i: 12, sup: 'SUP-DELPH', sku: 'BRK-DRUM-HILUX', qty: 40, status: 'APPROVED', etaOffset: 7, varAmt: 0 },
    { i: 13, sup: 'SUP-MAHLE', sku: 'COL-RAD-BMWX5', qty: 16, status: 'SENT', etaOffset: -2, varAmt: 0 },
  ].filter((p) => !poIdByNumber.has(`PO-2026-${9200 + p.i}`));

  let purchaseOrdersAdded = 0;
  if (poDefs.length > 0) {
    const poValues = poDefs.map((pd) => {
      const sup = supByCode.get(pd.sup)!;
      const prod = prodBySku.get(pd.sku)!;
      const unitCost = Number(prod.purchasePrice);
      const subtotal = unitCost * pd.qty;
      const freight = Math.round(subtotal * 0.055);
      const customs = Math.round(subtotal * 0.04);
      const total = subtotal + freight + customs;
      return {
        organizationId,
        poNumber: `PO-2026-${9200 + pd.i}`,
        supplierId: sup.id,
        warehouseId: whDxb.id,
        orderDate: daysAgo(24 - (pd.i % 12)),
        expectedDate: pd.etaOffset < 0 ? daysAgo(Math.abs(pd.etaOffset)) : daysFromNow(pd.etaOffset),
        subtotal: round2(subtotal),
        freightEstimate: round2(freight),
        customsEstimate: round2(customs),
        totalAmount: round2(total),
        status: pd.status,
        notes: pd.etaOffset < 0 && pd.status !== 'RECEIVED' ? `Overdue by ${Math.abs(pd.etaOffset)} days — carrier delayed` : null,
        isDemo: true,
      };
    });
    const insertedPos = await db.insert(purchaseOrders).values(poValues).returning();
    purchaseOrdersAdded = insertedPos.length;
    insertedPos.forEach((p) => poIdByNumber.set(p.poNumber, p.id));

    const lineValues = poDefs.map((pd, idx) => {
      const po = insertedPos[idx];
      const prod = prodBySku.get(pd.sku)!;
      const unitCost = Number(prod.purchasePrice);
      const recQty = pd.status === 'RECEIVED' ? pd.qty : pd.status === 'PARTIAL_RECEIPT' ? Math.round(pd.qty * 0.6) : 0;
      return {
        purchaseOrderId: po.id,
        productId: prod.id,
        quantity: round4(pd.qty),
        receivedQty: round4(recQty),
        unitCost: round4(unitCost),
        lineTotal: round2(unitCost * pd.qty),
      };
    });
    const insertedLines = await db.insert(purchaseOrderLines).values(lineValues).returning();

    const receiptDefs = poDefs
      .map((pd, idx) => ({ pd, po: insertedPos[idx], poLine: insertedLines[idx] }))
      .filter(({ pd }) => pd.status === 'RECEIVED' || pd.status === 'PARTIAL_RECEIPT');

    if (receiptDefs.length > 0) {
      const grnValues = receiptDefs.map(({ pd, po }) => {
        const prod = prodBySku.get(pd.sku)!;
        const subtotal = Number(prod.purchasePrice) * pd.qty;
        return {
          organizationId,
          grnNumber: `GRN-2026-${500 + pd.i}`,
          purchaseOrderId: po.id,
          warehouseId: whDxb.id,
          receiptDate: daysAgo(5 + (pd.i % 7)),
          freightTotal: round2(Math.round(subtotal * 0.055) * 0.8),
          customsTotal: round2(Math.round(subtotal * 0.04) * 0.8),
          qcStatus: 'PASSED',
          status: 'POSTED',
          receivedBy: userId,
        };
      });
      const insertedGrns = await db.insert(goodsReceipts).values(grnValues).returning();

      await Promise.all([
        db.insert(goodsReceiptLines).values(
          receiptDefs.map(({ pd, poLine }, idx) => {
            const prod = prodBySku.get(pd.sku)!;
            const unitCost = Number(prod.purchasePrice);
            const recQty = pd.status === 'RECEIVED' ? pd.qty : Math.round(pd.qty * 0.6);
            return {
              goodsReceiptId: insertedGrns[idx].id,
              poLineId: poLine.id,
              productId: prod.id,
              quantityReceived: round4(recQty),
              unitPurchaseCost: round4(unitCost),
              landedUnitCost: round4(unitCost * 1.095),
            };
          }),
        ),
        db.insert(qualityInspections).values(
          receiptDefs.map(({ pd }, idx) => {
            const prod = prodBySku.get(pd.sku)!;
            const recQty = pd.status === 'RECEIVED' ? pd.qty : Math.round(pd.qty * 0.6);
            return {
              organizationId,
              inspectionNumber: `QC-2026-${600 + pd.i}`,
              goodsReceiptId: insertedGrns[idx].id,
              productId: prod.id,
              inspectedQty: round4(recQty),
              passedQty: round4(recQty),
              rejectedQty: '0',
              result: 'PASSED',
              notes: 'Batch packaging, OEM markings, and dimensional tolerance approved.',
              inspectedBy: userId,
            };
          }),
        ),
        db.insert(supplierInvoices).values(
          receiptDefs.map(({ pd, po }) => {
            const sup = supByCode.get(pd.sup)!;
            const prod = prodBySku.get(pd.sku)!;
            const unitCost = Number(prod.purchasePrice);
            const recQty = pd.status === 'RECEIVED' ? pd.qty : Math.round(pd.qty * 0.6);
            const grnAmt = recQty * unitCost;
            return {
              organizationId,
              invoiceNumber: `SINV-${sup.code.replace('SUP-', '')}-${7100 + pd.i}`,
              purchaseOrderId: po.id,
              supplierId: sup.id,
              poAmount: round2(unitCost * pd.qty),
              grnAmount: round2(grnAmt),
              invoiceAmount: round2(grnAmt + pd.varAmt),
              varianceAmount: round2(pd.varAmt),
              matchStatus: pd.varAmt > 0 ? 'VARIANCE_FLAGGED' : 'MATCHED',
            };
          }),
        ),
      ]);
    }
  }

  // 9. Requisitions, RFQ & Supplier Quotes (parallelized bulk inserts)
  const existingPr = await db
    .select({ id: purchaseRequisitions.id })
    .from(purchaseRequisitions)
    .where(eq(purchaseRequisitions.reqNumber, 'PR-BIG-401'))
    .limit(1);
  if (existingPr.length === 0) {
    await db.insert(purchaseRequisitions).values([
      { organizationId, reqNumber: 'PR-BIG-401', warehouseId: whDxb.id, productId: prodBySku.get('ENG-INJ-MERC')!.id, requestedQty: '20', estimatedUnitCost: '410', reason: 'Stock below safety threshold (10 avail vs 16 ROP)', status: 'PENDING', requestedBy: userId },
      { organizationId, reqNumber: 'PR-BIG-402', warehouseId: whDxb.id, productId: prodBySku.get('SUS-STR-RRSP')!.id, requestedQty: '10', estimatedUnitCost: '1420', reason: 'Stock below ROP (5 avail vs 6 ROP)', status: 'PENDING', requestedBy: userId },
      { organizationId, reqNumber: 'PR-BIG-403', warehouseId: whAuh.id, productId: prodBySku.get('FLT-OIL-BMWN55')!.id, requestedQty: '100', estimatedUnitCost: '24', reason: 'Quarterly BMW service contract demand', status: 'APPROVED', requestedBy: userId },
      { organizationId, reqNumber: 'PR-BIG-404', warehouseId: whRak.id, productId: prodBySku.get('COL-FAN-FORD')!.id, requestedQty: '16', estimatedUnitCost: '385', reason: 'Summer cooling campaign preparation', status: 'PENDING', requestedBy: userId },
    ]);
  }

  const existingRfq = await db
    .select({ id: rfqs.id })
    .from(rfqs)
    .where(eq(rfqs.rfqNumber, 'RFQ-BIG-210'))
    .limit(1);
  if (existingRfq.length === 0) {
    const [rfq2] = await db
      .insert(rfqs)
      .values({ organizationId, rfqNumber: 'RFQ-BIG-210', productId: prodBySku.get('SUS-STR-RRSP')!.id, quantity: '10', status: 'COMPARED' })
      .returning();
    await db.insert(supplierQuotations).values([
      { rfqId: rfq2.id, supplierId: supByCode.get('SUP-BILST')!.id, quotedUnitPrice: '1395.00', leadTimeDays: 23, notes: 'OEM German factory shipment', isSelected: true },
      { rfqId: rfq2.id, supplierId: supByCode.get('SUP-ZF')!.id, quotedUnitPrice: '1440.00', leadTimeDays: 19, notes: 'Air express surcharge included', isSelected: false },
      { rfqId: rfq2.id, supplierId: supByCode.get('SUP-MONRO')!.id, quotedUnitPrice: '1310.00', leadTimeDays: 32, notes: 'Equivalent aftermarket spec', isSelected: false },
    ]);
  }

  // 10. 12 CRM Leads
  const existingLead = await db
    .select({ id: crmLeads.id })
    .from(crmLeads)
    .where(eq(crmLeads.leadNumber, 'LD-BIG-201'))
    .limit(1);
  if (existingLead.length === 0) {
    await db.insert(crmLeads).values([
      { organizationId, leadNumber: 'LD-BIG-201', companyName: 'Al-Rostamani Commercial Fleet', contactName: 'Hamad Al-Suwaidi', email: 'hamad@example.com', stage: 'WON', expectedValue: '320000', source: 'Referral', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-202', companyName: 'Dubai Municipality Transport', contactName: 'Salma Rashid', email: 'salma@example.com', stage: 'QUOTED', expectedValue: '540000', source: 'RFP Tender', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-203', companyName: 'Apex 4x4 Desert Mods', contactName: 'Samer Haddad', email: 'samer@example.com', stage: 'QUALIFIED', expectedValue: '112000', source: 'Trade Show', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-204', companyName: 'Emirates Classic Car Club', contactName: 'Arthur Bennett', email: 'arthur@example.com', stage: 'NEW', expectedValue: '75000', source: 'Website', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-205', companyName: 'Al-Ain Heavy Trucks LLC', contactName: 'Tariq Saeed', email: 'tariq@example.com', stage: 'ENQUIRY', expectedValue: '245000', source: 'Cold Outreach', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-206', companyName: 'Sharjah Tire & Brake Express', contactName: 'Waleed Nassar', email: 'waleed@example.com', stage: 'QUOTED', expectedValue: '168000', source: 'Referral', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-207', companyName: 'RAK Marine Fleet Services', contactName: 'Ali Hassan', email: 'ali@example.com', stage: 'QUALIFIED', expectedValue: '192000', source: 'Direct', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-208', companyName: 'Zayed City Auto Plaza', contactName: 'Reem Al-Mansoor', email: 'reem@example.com', stage: 'NEW', expectedValue: '94000', source: 'Website', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-209', companyName: 'Gulf EV & Hybrid Workshop', contactName: 'Rohan Mehta', email: 'rohan@example.com', stage: 'ENQUIRY', expectedValue: '134000', source: 'Trade Show', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-210', companyName: 'Fujairah Logistics Carriers', contactName: 'Yousef Ali', email: 'yousef@example.com', stage: 'LOST', expectedValue: '210000', source: 'RFP Tender', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-211', companyName: 'Jebel Ali Courier Vans', contactName: 'Karan Sharma', email: 'karan@example.com', stage: 'WON', expectedValue: '285000', source: 'Referral', isDemo: true },
      { organizationId, leadNumber: 'LD-BIG-212', companyName: 'Luxury German Motors DXB', contactName: 'Stefan Vogel', email: 'stefan@example.com', stage: 'QUOTED', expectedValue: '176000', source: 'Direct', isDemo: true },
    ]);
  }

  // 11. 10 Shipments + 20 Events (bulk insert)
  const shpDefs = [
    { num: 'SHP-BIG-601', dir: 'INBOUND', ref: 'PO-2026-9203', carrier: 'Hapag-Lloyd', orig: 'Hamburg, Germany', dest: 'Jebel Ali Port', cost: 3400, cust: 'CLEARED', eta: 5, st: 'IN_TRANSIT' },
    { num: 'SHP-BIG-602', dir: 'INBOUND', ref: 'PO-2026-9204', carrier: 'NYK Line', orig: 'Nagoya, Japan', dest: 'Jebel Ali Port', cost: 4200, cust: 'PENDING', eta: 11, st: 'IN_TRANSIT' },
    { num: 'SHP-BIG-603', dir: 'INBOUND', ref: 'PO-2026-9205', carrier: 'DHL Global Forwarding', orig: 'Bremen, Germany', dest: 'DXB Cargo Village', cost: 2890, cust: 'HELD', eta: -4, st: 'DELAYED' },
    { num: 'SHP-BIG-604', dir: 'INBOUND', ref: 'PO-2026-9207', carrier: 'MSC Mediterranean', orig: 'Yokohama, Japan', dest: 'Jebel Ali Port', cost: 5100, cust: 'PENDING', eta: -7, st: 'DELAYED' },
    { num: 'SHP-BIG-605', dir: 'INBOUND', ref: 'PO-2026-9209', carrier: 'Maersk Line', orig: 'Rotterdam, Netherlands', dest: 'Jebel Ali Port', cost: 2950, cust: 'CUSTOMS', eta: 3, st: 'CUSTOMS' },
    { num: 'SHP-BIG-606', dir: 'OUTBOUND', ref: 'SO-2026-5100', carrier: 'Aramex Freight', orig: 'WH-DXB Jebel Ali', dest: 'Al-Futtaim Dubai', cost: 280, cust: 'NOT_APPLICABLE', eta: -39, st: 'DELIVERED' },
    { num: 'SHP-BIG-607', dir: 'OUTBOUND', ref: 'SO-2026-5104', carrier: 'Emirates Post Cargo', orig: 'WH-DXB Jebel Ali', dest: 'Mussafah, Abu Dhabi', cost: 420, cust: 'NOT_APPLICABLE', eta: -25, st: 'DELIVERED' },
    { num: 'SHP-BIG-608', dir: 'OUTBOUND', ref: 'TRF-BIG-005', carrier: 'Internal Fleet #04', orig: 'WH-DXB Jebel Ali', dest: 'WH-RAK Hub', cost: 510, cust: 'NOT_APPLICABLE', eta: 1, st: 'IN_TRANSIT' },
    { num: 'SHP-BIG-609', dir: 'OUTBOUND', ref: 'SO-2026-5116', carrier: 'Internal Fleet #02', orig: 'WH-RAK Hub', dest: 'RAK Heavy Equipment', cost: 190, cust: 'NOT_APPLICABLE', eta: 2, st: 'PREPARING' },
    { num: 'SHP-BIG-610', dir: 'INBOUND', ref: 'PO-2026-9200', carrier: 'MSC Mediterranean', orig: 'Genoa, Italy', dest: 'Jebel Ali Port', cost: 3120, cust: 'CLEARED', eta: -12, st: 'DELIVERED' },
  ];

  const existingShp = await db
    .select({ id: shipments.id })
    .from(shipments)
    .where(eq(shipments.shipmentNumber, 'SHP-BIG-601'))
    .limit(1);
  let shipmentsAdded = 0;
  if (existingShp.length === 0) {
    const insertedShps = await db
      .insert(shipments)
      .values(
        shpDefs.map((s) => ({
          organizationId,
          shipmentNumber: s.num,
          direction: s.dir,
          referenceDocType: s.ref.startsWith('PO') ? 'PO' : s.ref.startsWith('TRF') ? 'TRANSFER' : 'SO',
          referenceDocNumber: s.ref,
          carrier: s.carrier,
          trackingNumber: `TRK-${s.num.slice(-3)}992`,
          origin: s.orig,
          destination: s.dest,
          freightCost: round2(s.cost),
          customsStatus: s.cust === 'CUSTOMS' ? 'PENDING' : s.cust,
          eta: s.eta < 0 ? daysAgo(Math.abs(s.eta)) : daysFromNow(s.eta),
          deliveredAt: s.st === 'DELIVERED' ? daysAgo(Math.abs(s.eta)) : null,
          status: s.st,
          isManualUpdate: true,
          isDemo: true,
        })),
      )
      .returning();
    shipmentsAdded = insertedShps.length;

    const eventRows = insertedShps.flatMap((row, idx) => {
      const s = shpDefs[idx];
      return [
        { shipmentId: row.id, eventDate: daysAgo(10), location: s.orig, status: 'DISPATCHED', description: 'Consignment released with commercial invoice & packing list', updatedBy: 'Operations Desk' },
        { shipmentId: row.id, eventDate: daysAgo(2), location: s.st === 'DELIVERED' ? s.dest : 'Regional Transit Hub', status: s.st, description: s.st === 'DELAYED' ? 'Customs documentation review delayed departure' : `Status updated to ${s.st}`, updatedBy: 'Manual carrier update' },
      ];
    });
    await db.insert(shipmentEvents).values(eventRows);
  }

  // 12. Returns, Blind Cycle Count, Approvals & Notifications
  const existingRma = await db.select({ id: returns.id }).from(returns).where(eq(returns.returnNumber, 'RMA-2026-101')).limit(1);
  if (existingRma.length === 0) {
    await db.insert(returns).values([
      { organizationId, returnNumber: 'RMA-2026-101', returnType: 'CUSTOMER_RETURN', productId: prodBySku.get('BRK-PAD-CAMRY')!.id, warehouseId: whDxb.id, quantity: '4', unitCost: '92', reason: 'Incorrect model ordered by workshop', status: 'COMPLETED' },
      { organizationId, returnNumber: 'RMA-2026-102', returnType: 'SUPPLIER_RETURN', productId: prodBySku.get('SUS-SHK-PATRL')!.id, warehouseId: whDxb.id, quantity: '2', unitCost: '132', reason: 'Damaged outer seal during transit', status: 'APPROVED' },
      { organizationId, returnNumber: 'RMA-2026-103', returnType: 'CUSTOMER_RETURN', productId: prodBySku.get('FLT-OIL-PATRL')!.id, warehouseId: whAuh.id, quantity: '12', unitCost: '12.5', reason: 'Surplus stock return within 30-day policy', status: 'REQUESTED' },
    ]);
  }

  const existingCnt = await db.select({ id: stockCounts.id }).from(stockCounts).where(eq(stockCounts.countNumber, 'CNT-BIG-042')).limit(1);
  if (existingCnt.length === 0) {
    const [cntBig] = await db
      .insert(stockCounts)
      .values({
        organizationId,
        countNumber: 'CNT-BIG-042',
        warehouseId: whDxb.id,
        countType: 'CYCLE',
        isBlind: true,
        status: 'PENDING_APPROVAL',
        notes: 'Monthly Class-A filtration & battery blind cycle count',
        createdBy: userId,
      })
      .returning();
    await db.insert(stockCountLines).values({
      countId: cntBig.id,
      productId: prodBySku.get('ELC-BAT-AGM95')!.id,
      systemQty: '54.0000',
      countedQty: '52.0000',
      varianceQty: '-2.0000',
      unitCost: '420.0000',
      varianceValue: '-840.0000',
    });

    await db.insert(approvalRequests).values([
      { organizationId, requestType: 'STOCK_ADJUSTMENT', entityType: 'stock_count', entityId: cntBig.id, referenceNumber: 'CNT-BIG-042', title: 'Approve battery cycle count variance (-2 units)', description: 'Blind count on ELC-BAT-AGM95 at WH-DXB recorded 2 missing units (AED -840.00).', amountValue: '840.00', status: 'PENDING', requestedBy: userId },
      { organizationId, requestType: 'PURCHASE_ORDER', entityType: 'purchase_order', entityId: poIdByNumber.get('PO-2026-9211') ?? 1, referenceNumber: 'PO-2026-9211', title: 'Approve Gates drive belt bulk order', description: 'PO value AED 4,555 exceeds auto-approval floor for Sharjah replenishment.', amountValue: '4555.00', status: 'PENDING', requestedBy: userId },
    ]);

    await db.insert(notifications).values([
      { organizationId, severity: 'CRITICAL', category: 'INVENTORY', title: 'Reorder alert: ENG-INJ-MERC', message: 'Available stock (10) below reorder point (16) at WH-DXB.', entityType: 'product', entityId: String(prodBySku.get('ENG-INJ-MERC')!.id) },
      { organizationId, severity: 'CRITICAL', category: 'INVENTORY', title: 'Reorder alert: SUS-STR-RRSP', message: 'Available stock (5) below reorder point (6) at WH-DXB.', entityType: 'product', entityId: String(prodBySku.get('SUS-STR-RRSP')!.id) },
      { organizationId, severity: 'WARNING', category: 'LOGISTICS', title: 'Delayed air shipment SHP-BIG-603', message: 'DHL Bremen consignment held in customs clearance (4 days overdue).', entityType: 'shipment', entityId: 'SHP-BIG-603' },
      { organizationId, severity: 'WARNING', category: 'PROCUREMENT', title: '3-Way match variance: PO-2026-9209', message: 'Continental invoice exceeds GRN receipt value by AED 680.00.', entityType: 'supplier_invoice', entityId: 'PO-2026-9209' },
    ]);
  }

  // 13. 24 SKU Demand Forecasts (bulk insert) & 4 Explainable AI Recommendations (completion marker!)
  const existingFc = await db
    .select({ id: forecasts.id })
    .from(forecasts)
    .where(eq(forecasts.modelName, 'Seasonal Exponential Smoothing (ETS)'))
    .limit(1);
  if (existingFc.length === 0) {
    const fcSkus = ['BRK-PAD-CAMRY', 'FLT-OIL-PATRL', 'FLT-AIR-LC300', 'ENG-SPK-NGK8', 'SUS-SHK-LC200', 'ELC-BAT-AGM95', 'COL-CMP-LC200', 'COL-CMP-PATRL'];
    const periods = ['2027-01', '2027-02', '2027-03'];
    const fcRows = fcSkus.flatMap((code) => {
      const p = prodBySku.get(code)!;
      const base = Number(p.avgDailyDemand) * 30;
      return periods.map((period, m) => {
        const mult = code.startsWith('COL-') ? 1.15 + m * 0.14 : 1 + m * 0.04;
        const pred = base * mult;
        return {
          organizationId,
          productId: p.id,
          warehouseId: whDxb.id,
          forecastPeriod: period,
          predictedQty: pred.toFixed(2),
          lowerBound: (pred * 0.85).toFixed(2),
          upperBound: (pred * 1.15).toFixed(2),
          actualQty: m === 0 ? (pred * 0.97).toFixed(2) : null,
          mapePct: m === 0 ? (2.8 + ((m + code.length) % 4)).toFixed(2) : null,
          modelName: 'Seasonal Exponential Smoothing (ETS)',
          modelVersion: 'v1.2',
          rationale: `Historical demand ${p.avgDailyDemand}/day, CV=${p.demandCv}, GCC seasonal uplift applied.`,
        };
      });
    });
    await db.insert(forecasts).values(fcRows);
  }

  await db.insert(aiRecommendations).values([
    {
      organizationId,
      category: 'REPLENISHMENT',
      severity: 'HIGH',
      title: COMPLETION_MARKER_TITLE,
      rationale: 'Current available stock is 10 units (~14 days of cover) vs 18-day Bosch lead time. High-margin Class A component.',
      recommendedAction: 'Release PO-2026-9206 for 20 units immediately via air consolidation.',
      payloadJson: { skuCode: 'ENG-INJ-MERC', suggestedQty: 20 },
      status: 'PENDING',
    },
    {
      organizationId,
      category: 'DEAD_STOCK',
      severity: 'HIGH',
      title: 'Clearance campaign for aged Audi comfort modules (ELC-MOD-AUDI)',
      rationale: '11 units valued at AED 7,680+ have aged 448 days with 0.05/day velocity (Class C/Z/N).',
      recommendedAction: 'Apply 20% clearance markdown for SilberArrows & Bavaria Euro Auto Care.',
      payloadJson: { skuCode: 'ELC-MOD-AUDI', ageDays: 448 },
      status: 'PENDING',
    },
    {
      organizationId,
      category: 'PRICING',
      severity: 'MEDIUM',
      title: 'Summer GCC A/C compressor demand ramp (+29%)',
      rationale: 'COL-CMP-LC200 and COL-CMP-PATRL forecast strong Q1/Q2 pre-summer workshop stocking.',
      recommendedAction: 'Lock Denso/Valeo Q2 pricing and raise WH-DXB safety stock by 25%.',
      payloadJson: { category: 'Cooling & HVAC', upliftPct: 29 },
      status: 'PENDING',
    },
    {
      organizationId,
      category: 'ANOMALY',
      severity: 'MEDIUM',
      title: 'Investigate Continental invoice variance (+AED 680)',
      rationale: '3-way match flagged unit price discrepancy between PO-2026-9209 and supplier invoice SINV-CONTI-7109.',
      recommendedAction: 'Request credit note from Continental Aftermarket prior to payment release.',
      payloadJson: { poNumber: 'PO-2026-9209', varianceAed: 680 },
      status: 'PENDING',
    },
  ]);

  return {
    seeded: true,
    message: 'Enterprise big demo dataset added successfully.',
    summary: {
      warehousesAdded,
      suppliersAdded,
      customersAdded,
      skusAdded,
      inwardLayersPosted: inwardCount,
      transfersPosted,
      salesOrdersPosted,
      purchaseOrdersAdded,
      shipmentsAdded,
    },
  };
}
