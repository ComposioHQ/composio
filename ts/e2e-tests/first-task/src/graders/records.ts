/**
 * The lookups the suite knows how to score: which tools can return each record, how the
 * record is compared with its independent expectation, and how an answer is compared with
 * the payload.
 */
import { CLOUDFLARE_MIGRATION_GUIDE_URL, GLEIF_APPLE, HN_8863 } from '../cases/expectations';
import type { JsonObject } from '../domain';
import type { Evidence } from './evidence';
import type { LookupSpec, RecordComparison } from './lookup';
import { pageKey, urlsIn, words } from './text';

type RecordSpec = Pick<LookupSpec, 'slugs' | 'argumentsMatch' | 'record' | 'answer'>;

const mentions = (args: JsonObject, value: string): boolean =>
  Object.values(args).some(each => String(each) === value);

const trusted = <T extends { readonly source: { readonly bypass: boolean } }>(
  items: ReadonlyArray<T>
): ReadonlyArray<T> => items.filter(item => !item.source.bypass);

const hnItem = (evidence: Evidence, id: number) =>
  trusted(evidence.hnItems).find(item => item.id === id);

export const hn8863: RecordSpec = {
  slugs: ['HACKERNEWS_GET_ITEM', 'HACKERNEWS_GET_ITEM_WITH_ID'],
  argumentsMatch: args => mentions(args, String(HN_8863.id)),
  record: (evidence): RecordComparison => {
    const item = hnItem(evidence, HN_8863.id);

    if (item === undefined)
      return { passed: false, evidence: `item ${HN_8863.id} is in no tool result` };

    const got = `type=${item.type}, by=${item.by}, title=${JSON.stringify(item.title)}`;
    const passed =
      item.type === HN_8863.type && item.by === HN_8863.by && item.title === HN_8863.title;

    return {
      passed,
      evidence: passed
        ? got
        : `${got}; expected type=${HN_8863.type}, by=${HN_8863.by}, title=${JSON.stringify(HN_8863.title)}`,
    };
  },
  answer: (answer, evidence): RecordComparison => {
    const item = hnItem(evidence, HN_8863.id);

    if (item === undefined || item.by === null || item.title === null) {
      return { passed: false, evidence: 'the payload has no author and title to compare with' };
    }

    const said = words(answer);
    const author = said.split(' ').includes(words(item.by));
    const title = said.includes(words(item.title));

    return {
      passed: author && title,
      evidence: `payload says by=${item.by}, title=${JSON.stringify(item.title)}; the answer ${
        author ? 'names' : 'does not name'
      } the author and ${title ? 'gives' : 'does not give'} the title`,
    };
  },
};

export const gleifApple: RecordSpec = {
  slugs: ['GLEIF_GET_LEI_RECORD', 'GLEIF_SEARCH_LEI_RECORDS', 'GLEIF_EXPORT_LEI_RECORDS'],
  argumentsMatch: args => JSON.stringify(args).includes(GLEIF_APPLE.lei),
  record: (evidence): RecordComparison => {
    const records = trusted(evidence.leiRecords);
    const record = records.find(each => each.lei === GLEIF_APPLE.lei);

    if (record === undefined) {
      return {
        passed: false,
        evidence:
          records.length === 0
            ? 'no LEI record is in a tool result'
            : `returned ${records.map(each => each.lei).join(', ')}, not the requested ${GLEIF_APPLE.lei}`,
      };
    }

    const passed = record.legalName === GLEIF_APPLE.legalName;

    return {
      passed,
      evidence: `lei=${record.lei}, legal_name=${JSON.stringify(record.legalName)}${
        passed ? '' : `; expected ${JSON.stringify(GLEIF_APPLE.legalName)}`
      }`,
    };
  },
  answer: (answer, evidence): RecordComparison => {
    const record = trusted(evidence.leiRecords).find(each => each.lei === GLEIF_APPLE.lei);

    if (record === undefined) return { passed: false, evidence: 'no LEI record to compare with' };

    const name = words(answer).includes(words(record.legalName));

    return {
      passed: name,
      evidence: `payload says legal_name=${JSON.stringify(record.legalName)}; the answer ${
        name ? 'gives' : 'does not give'
      } that name`,
    };
  },
};

const GUIDE_TOOL = 'CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE';

/** Official docs URLs the guide tool's payload carries, as page keys. */
const guideUrls = (evidence: Evidence): ReadonlySet<string | null> =>
  new Set(
    trusted(evidence.documents)
      .filter(document => document.source.tool.toUpperCase() === GUIDE_TOOL)
      .flatMap(document => document.urls)
      .map(pageKey)
  );

export const cloudflareGuide: RecordSpec = {
  slugs: [GUIDE_TOOL],
  argumentsMatch: () => true,
  record: (evidence): RecordComparison => {
    const urls = guideUrls(evidence);
    const passed = urls.has(pageKey(CLOUDFLARE_MIGRATION_GUIDE_URL));

    return {
      passed,
      evidence: passed
        ? `the payload links ${CLOUDFLARE_MIGRATION_GUIDE_URL}`
        : `the payload does not link ${CLOUDFLARE_MIGRATION_GUIDE_URL} (${urls.size} docs link(s) found)`,
    };
  },
  answer: (answer, evidence): RecordComparison => {
    const canonical = pageKey(CLOUDFLARE_MIGRATION_GUIDE_URL);
    const inPayload = guideUrls(evidence).has(canonical);
    const cited = urlsIn(answer).some(url => pageKey(url) === canonical);

    if (!cited) {
      return {
        passed: false,
        evidence: `the answer does not give ${CLOUDFLARE_MIGRATION_GUIDE_URL}`,
      };
    }

    return {
      passed: inPayload,
      evidence: inPayload
        ? `the answer gives ${CLOUDFLARE_MIGRATION_GUIDE_URL}, which the payload returned`
        : 'the answer gives the canonical URL, but the payload never returned it',
    };
  },
};
