import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { KaelNichijouDB, ensureInitialData } from '@/db/database';
import {
  addAirdropToSingleDay,
  addAirdropToTemplate,
  normalizeAirdropUrl,
  saveAirdrop,
  saveTemplateWithVersion,
} from '@/db/repositories';
import {
  buildExportPayload,
  importPayloadToDb,
  validateImportPayload,
} from '@/domain/exportImport';
import { resolveDaySchedule } from '@/domain/scheduleEngine';
import type {
  AirdropItem,
  Category,
  DayOverride,
  SchedulePlan,
  TemplateSlot,
  TemplateVersion,
} from '@/types/models';

const base = {
  created_at: '2026-04-01T00:00:00.000Z',
  updated_at: '2026-04-01T00:00:00.000Z',
  deleted_at: null,
  device_id: 'dev-1',
};

const categories: Category[] = [
  {
    ...base,
    id: 'cat-work',
    name: 'Kerja',
    color: 'cyan',
    icon: 'briefcase',
    counts_toward_stats: true,
  },
];

describe('airdrop schedule & integration', () => {
  it('resolves active routine airdrops by weekday and ignores done or holiday days', () => {
    const airdrops: AirdropItem[] = [
      {
        ...base,
        id: 'ad-1',
        name: 'Monad Testnet',
        url: 'https://testnet.monad.xyz/',
        kind: 'Testnet',
        tge_date: '2026-06-01',
        capital_usd: 0,
        status: 'active',
        notes: 'Faucet + swap',
        schedule_enabled: true,
        schedule_time: '20:00',
        schedule_duration_minutes: 15,
        schedule_weekdays: ['1', '3', '5'], // Sen, Rab, Jum
        schedule_category_id: 'cat-work',
      },
      {
        ...base,
        id: 'ad-2',
        name: 'Selesai Project',
        url: 'https://done.example.com/',
        kind: 'Retroactive',
        tge_date: null,
        capital_usd: 25,
        status: 'done',
        notes: '',
        schedule_enabled: true,
        schedule_time: '21:00',
        schedule_duration_minutes: 15,
        schedule_weekdays: [],
        schedule_category_id: 'cat-work',
      },
    ];

    // 2026-04-01 is Wednesday ('3') -> ad-1 included, ad-2 skipped because status is 'done'
    const wed = resolveDaySchedule({
      date: '2026-04-01',
      plans: [],
      versions: [],
      templateSlots: [],
      overrides: [],
      logs: [],
      categories,
      airdrops,
    });
    expect(wed.slots).toHaveLength(1);
    expect(wed.slots[0].slot_id).toBe('airdrop-routine:ad-1');
    expect(wed.slots[0].airdrop_url).toBe('https://testnet.monad.xyz/');
    expect(wed.slots[0].is_airdrop_routine).toBe(true);

    // 2026-04-02 is Thursday ('4') -> ad-1 not scheduled on Thursday
    const thu = resolveDaySchedule({
      date: '2026-04-02',
      plans: [],
      versions: [],
      templateSlots: [],
      overrides: [],
      logs: [],
      categories,
      airdrops,
    });
    expect(thu.slots).toHaveLength(0);

    // Holiday suppresses routine airdrop
    const holidayOv: DayOverride[] = [
      {
        ...base,
        id: 'ov-h',
        date: '2026-04-01',
        kind: 'holiday',
        note: 'Libur',
        patch: null,
      },
    ];
    const holidayRes = resolveDaySchedule({
      date: '2026-04-01',
      plans: [],
      versions: [],
      templateSlots: [],
      overrides: holidayOv,
      logs: [],
      categories,
      airdrops,
    });
    expect(holidayRes.isHoliday).toBe(true);
    expect(holidayRes.slots).toHaveLength(0);
  });

  it('enriches template slots and single-day overrides linked to an airdrop', () => {
    const airdrops: AirdropItem[] = [
      {
        ...base,
        id: 'ad-tpl',
        name: 'Abstract XP',
        url: 'https://abs.xyz/',
        kind: 'Point Farming',
        tge_date: null,
        capital_usd: 0,
        status: 'waiting_tge',
        notes: '',
        schedule_enabled: false,
        schedule_time: null,
        schedule_duration_minutes: 15,
        schedule_weekdays: [],
        schedule_category_id: null,
      },
    ];
    const versions: TemplateVersion[] = [
      { ...base, id: 'v1', template_id: 't1', effective_from: '2026-04-01' },
    ];
    const templateSlots: TemplateSlot[] = [
      {
        ...base,
        id: 's1',
        template_id: 't1',
        version_id: 'v1',
        start_time: '19:30',
        duration_minutes: 20,
        title: 'Airdrop: Abstract XP',
        category_id: 'cat-work',
        color: 'cyan',
        icon: 'sparkles',
        sort_order: 0,
        airdrop_id: 'ad-tpl',
      },
    ];
    const plans: SchedulePlan[] = [
      {
        ...base,
        id: 'p1',
        name: 'Rencana Harian',
        start_date: '2026-04-01',
        end_date: '2026-04-30',
        default_template_id: 't1',
        weekday_template_ids: {},
        active: true,
      },
    ];

    const resolved = resolveDaySchedule({
      date: '2026-04-05',
      plans,
      versions,
      templateSlots,
      overrides: [],
      logs: [],
      categories,
      airdrops,
    });

    expect(resolved.slots).toHaveLength(1);
    expect(resolved.slots[0].airdrop_id).toBe('ad-tpl');
    expect(resolved.slots[0].airdrop_url).toBe('https://abs.xyz/');
    expect(resolved.slots[0].airdrop_kind).toBe('Point Farming');
  });

  it('normalizes URLs, saves airdrops with $0 default capital, attaches to template/day, and exports/imports cleanly', async () => {
    expect(normalizeAirdropUrl('testnet.monad.xyz')).toBe('https://testnet.monad.xyz/');
    expect(() => normalizeAirdropUrl('javascript:alert(1)')).toThrow();

    const db1 = new KaelNichijouDB('test-airdrop-db-1');
    await ensureInitialData(db1);

    const ad = await saveAirdrop(
      {
        name: 'Berachain',
        url: 'faucet.berachain.com',
        kind: 'Testnet',
        tge_date: '2026-07-15',
        capital_usd: 0,
        status: 'active',
        notes: 'Claim faucet',
      },
      db1
    );
    expect(ad.capital_usd).toBe(0);
    expect(ad.url).toBe('https://faucet.berachain.com/');

    const { template } = await saveTemplateWithVersion(
      {
        name: 'Template Malam',
        effectiveFrom: '2026-04-01',
        slots: [
          {
            start_time: '19:00',
            duration_minutes: 30,
            title: 'Baca Berita',
            category_id: null,
            color: null,
            icon: null,
          },
        ],
      },
      db1
    );

    await addAirdropToTemplate(
      {
        airdrop: ad,
        templateId: template.id,
        startTime: '20:00',
        durationMinutes: 15,
        effectiveFrom: '2026-04-01',
        categoryId: null,
      },
      db1
    );

    await addAirdropToSingleDay(
      {
        airdrop: ad,
        date: '2026-04-10',
        startTime: '21:00',
        durationMinutes: 15,
        categoryId: null,
      },
      db1
    );

    const payload = await buildExportPayload(db1);
    expect(payload.data.airdrops).toHaveLength(1);

    const db2 = new KaelNichijouDB('test-airdrop-db-2');
    await ensureInitialData(db2);
    const parsed = validateImportPayload(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      await importPayloadToDb(db2, parsed.payload, 'replace');
    }
    const importedAirdrops = await db2.airdrops.toArray();
    expect(importedAirdrops).toHaveLength(1);
    expect(importedAirdrops[0].name).toBe('Berachain');

    await db1.delete();
    await db2.delete();
  });
});
