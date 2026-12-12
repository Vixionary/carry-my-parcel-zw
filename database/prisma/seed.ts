import { PrismaClient } from '@prisma/client';
import crypto from 'node:crypto';
import { ZIMBABWE_HUBS, DEFAULT_ZW_PRICING_RULE, DEFAULT_PROHIBITED_KEYWORDS } from '@cmp/shared';

const prisma = new PrismaClient();

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

async function seedSystemData() {
  console.log('Seeding core system roles, permissions, categories, pricing & Zimbabwe corridor hubs...');

  const roles = [
    { name: 'USER', description: 'Standard dual-role user (Sender + Traveller)' },
    { name: 'TRAVELLER', description: 'Verified vehicle traveller' },
    { name: 'BUSINESS_USER', description: 'Business portal member' },
    { name: 'SUPPORT_ADMIN', description: 'Customer support & ticket triage' },
    { name: 'COMPLIANCE_ADMIN', description: 'KYC, vehicle & business verification' },
    { name: 'FINANCE_ADMIN', description: 'Payments, refunds, payouts & pricing rules' },
    { name: 'OPS_ADMIN', description: 'Marketplace & journey monitoring' },
    { name: 'SUPER_ADMIN', description: 'Full platform governance' },
  ];

  for (const r of roles) {
    await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r,
    });
  }

  const categories = [
    { code: 'DOCUMENTS', name: 'Documents & Envelopes', description: 'Contracts, certificates, printed matter', priceMultiplier: 0.9 },
    { code: 'CLOTHING', name: 'Clothing & Textiles', description: 'Apparel, footwear, fabrics', priceMultiplier: 1.0 },
    { code: 'ELECTRONICS', name: 'Electronics & Accessories', description: 'Phones, laptops, inverters, solar gear', priceMultiplier: 1.2, requiresReview: false },
    { code: 'RETAIL', name: 'Retail Products', description: 'Packaged consumer goods & e-commerce orders', priceMultiplier: 1.0 },
    { code: 'HOUSEHOLD', name: 'Household Goods', description: 'Small appliances, kitchenware, home items', priceMultiplier: 1.05 },
    { code: 'BUSINESS_SUPPLIES', name: 'Business Supplies', description: 'Spare parts, stationery, commercial stock', priceMultiplier: 1.0 },
    { code: 'BOOKS', name: 'Books & Educational Materials', description: 'Textbooks, study kits, school supplies', priceMultiplier: 0.95 },
    { code: 'OTHER_APPROVED', name: 'Other Approved Goods', description: 'Non-restricted personal or SME goods', priceMultiplier: 1.0 },
  ];

  for (const c of categories) {
    await prisma.parcelCategory.upsert({
      where: { code: c.code },
      update: { name: c.name, description: c.description, priceMultiplier: c.priceMultiplier },
      create: c,
    });
  }

  for (const kw of DEFAULT_PROHIBITED_KEYWORDS) {
    await prisma.prohibitedItem.upsert({
      where: { name: kw.toUpperCase() },
      update: {},
      create: {
        name: kw.toUpperCase(),
        keyword: kw,
        reason: 'Prohibited under Carry My Parcel ZW Safety Policy & Zimbabwe law.',
        severity: 'BLOCK',
      },
    });
  }

  await prisma.pricingRule.upsert({
    where: { name: DEFAULT_ZW_PRICING_RULE.name },
    update: {},
    create: {
      name: DEFAULT_ZW_PRICING_RULE.name,
      currency: DEFAULT_ZW_PRICING_RULE.currency,
      baseFee: DEFAULT_ZW_PRICING_RULE.baseFee,
      perKmRate: DEFAULT_ZW_PRICING_RULE.perKmRate,
      perKgRate: DEFAULT_ZW_PRICING_RULE.perKgRate,
      volumetricDivisor: DEFAULT_ZW_PRICING_RULE.volumetricDivisor,
      detourPerKmRate: DEFAULT_ZW_PRICING_RULE.detourPerKmRate,
      expressMultiplier: DEFAULT_ZW_PRICING_RULE.expressMultiplier,
      sameDayMultiplier: DEFAULT_ZW_PRICING_RULE.sameDayMultiplier,
      demandMultiplier: DEFAULT_ZW_PRICING_RULE.demandMultiplier,
      minPrice: DEFAULT_ZW_PRICING_RULE.minPrice,
      maxPrice: DEFAULT_ZW_PRICING_RULE.maxPrice,
      commissionRate: DEFAULT_ZW_PRICING_RULE.commissionRate,
      maxCounterOfferDeviationPct: DEFAULT_ZW_PRICING_RULE.maxCounterOfferDeviationPct,
      isActive: true,
    },
  });

  await prisma.systemSetting.upsert({
    where: { key: 'matching.weights' },
    update: {},
    create: {
      key: 'matching.weights',
      valueJson: {
        routeCompatibility: 0.35,
        detourScore: 0.25,
        timeCompatibility: 0.15,
        capacityAvailability: 0.15,
        categoryCompatibility: 0.1,
      },
      description: 'Configurable route-matching ranking weights',
    },
  });

  // Seed Zimbabwe corridor hub locations
  for (const hub of ZIMBABWE_HUBS) {
    const existing = await prisma.location.findFirst({
      where: { city: hub.city, isHub: true },
    });
    if (!existing) {
      await prisma.location.create({
        data: {
          label: hub.label ?? hub.name,
          city: hub.city,
          province: hub.province,
          countryCode: 'ZW',
          latitude: hub.lat,
          longitude: hub.lng,
          isHub: true,
        },
      });
    }
  }
}

async function seedDevelopmentFixtures() {
  if (process.env.NODE_ENV === 'production') {
    console.log('Skipping development/staging test fixtures because NODE_ENV=production.');
    return;
  }

  console.log('Seeding [DEV/STAGING] pilot corridor test accounts (Harare -> Bulawayo)...');

  const superAdminRole = await prisma.role.findUnique({ where: { name: 'SUPER_ADMIN' } });
  const userRole = await prisma.role.findUnique({ where: { name: 'USER' } });
  const travellerRole = await prisma.role.findUnique({ where: { name: 'TRAVELLER' } });

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin.dev@carrymyparcel.co.zw' },
    update: {},
    create: {
      email: 'admin.dev@carrymyparcel.co.zw',
      phoneE164: '+263771000001',
      passwordHash: hashPasswordScrypt('DevAdmin#2026!'),
      firstName: 'QuvaQa',
      lastName: 'Administrator',
      phoneVerified: true,
      emailVerified: true,
    },
  });

  if (superAdminRole) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: adminUser.id, roleId: superAdminRole.id } },
      update: {},
      create: { userId: adminUser.id, roleId: superAdminRole.id },
    });
  }

  const traveller = await prisma.user.upsert({
    where: { email: 'traveller.dev@carrymyparcel.co.zw' },
    update: {},
    create: {
      email: 'traveller.dev@carrymyparcel.co.zw',
      phoneE164: '+263772111222',
      passwordHash: hashPasswordScrypt('DevTraveller#2026!'),
      firstName: 'Tendai',
      lastName: 'Moyo',
      phoneVerified: true,
      emailVerified: true,
      travellerStatus: 'APPROVED',
      ratingAvg: 4.85,
      ratingCount: 14,
    },
  });

  if (userRole && travellerRole) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: traveller.id, roleId: userRole.id } },
      update: {},
      create: { userId: traveller.id, roleId: userRole.id },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: traveller.id, roleId: travellerRole.id } },
      update: {},
      create: { userId: traveller.id, roleId: travellerRole.id },
    });
  }

  const sender = await prisma.user.upsert({
    where: { email: 'sender.dev@carrymyparcel.co.zw' },
    update: {},
    create: {
      email: 'sender.dev@carrymyparcel.co.zw',
      phoneE164: '+263773333444',
      passwordHash: hashPasswordScrypt('DevSender#2026!'),
      firstName: 'Rudo',
      lastName: 'Chikwanda',
      phoneVerified: true,
      emailVerified: true,
    },
  });

  if (userRole) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: sender.id, roleId: userRole.id } },
      update: {},
      create: { userId: sender.id, roleId: userRole.id },
    });
  }

  await prisma.vehicle.upsert({
    where: { registrationNumber: 'AFZ-4821' },
    update: {},
    create: {
      ownerId: traveller.id,
      make: 'Toyota',
      model: 'Hilux GD-6 Double Cab',
      year: 2021,
      color: 'Silver',
      vehicleType: 'PICKUP',
      registrationNumber: 'AFZ-4821',
      maxWeightKg: 120,
      maxVolumeCm3: 600000,
      verificationStatus: 'APPROVED',
      insuranceExpiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
      roadworthyExpiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
    },
  });
}

async function main() {
  await seedSystemData();
  await seedDevelopmentFixtures();
  console.log('Carry My Parcel ZW database seed complete.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
