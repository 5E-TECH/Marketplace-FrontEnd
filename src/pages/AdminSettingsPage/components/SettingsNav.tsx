import { ArrowUpRight, Check, ChevronDown, ChevronRight } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog } from '../../../shared/ui/Dialog/Dialog';
import { SECTION_COUNT, SETTINGS_GROUPS, sectionPath, type SettingsGroup, type SettingsSection } from '../settingsSections';
import styles from '../AdminSettingsPage.module.css';

/** «Bu bo‘limda oxirgi o‘zgarish»: vaqt, kim, izoh. Ma'lumot yo'q (yuklanmoqda, xato, API yo'q) — blok chiqmaydi. */
export interface LastChangeInfo {
  at: string;
  name: string | null;
  comment: string | null;
}

const AUDIT_PATH = '/admin/audit-logs';

function SectionLinkBody({ section }: { section: SettingsSection }) {
  const { t } = useTranslation();
  return (
    <span className={styles.linkText}>
      <span className={styles.linkName}>{t(section.name)}</span>
      <span className={styles.linkDesc}>{t(section.desc)}</span>
    </span>
  );
}

function WhoChanges() {
  const { t } = useTranslation();
  return (
    <>
      <p className={styles.label}>{t('fs.who')}</p>
      <p className={styles.who}><strong className={styles.strong}>{t('fs.whoSuper')}</strong> {t('fs.whoSuperText')}</p>
      <p className={styles.who}><strong className={styles.strong}>{t('fs.whoAdmin')}</strong> {t('fs.whoAdminText')}</p>
    </>
  );
}

const lastTail = (last: LastChangeInfo) => [shortOptionalName(last.name), last.comment].filter(Boolean).join(' · ');

/** Desktop: «Bo‘limlar» ro'yxati, «Kim o‘zgartiradi», oxirgi o'zgarish va «Audit jurnali». */
export function SettingsNav({ current, last }: { current: string; last: LastChangeInfo | null }) {
  const { t } = useTranslation();
  return (
    <nav className={styles.nav} aria-labelledby="settings-nav-title" data-testid="settings-nav">
      <p id="settings-nav-title" className={styles.navTitle}>{t('fs.sections')}</p>
      {SETTINGS_GROUPS.map((group, index) => (
        <Fragment key={group.id}>
          <p className={styles.groupLabel} data-first={index === 0 || undefined}>{t(group.title)}</p>
          <ul className={styles.list}>
            {group.sections.map((section) => (
              <li key={section.slug}>
                <Link
                  to={sectionPath(section.slug)}
                  className={styles.link}
                  aria-current={section.slug === current ? 'page' : undefined}
                  aria-label={section.external ? `${t(section.name)} ${t('fs.externalSr')}` : undefined}
                >
                  <SectionLinkBody section={section} />
                  {section.external ? <span className={styles.linkIcon} title={t('fs.external')}><ArrowUpRight aria-hidden /></span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
      <div className={styles.navFoot}>
        <WhoChanges />
        {last ? (
          <>
            <p className={styles.label}>{t('fs.lastChange')}</p>
            <p className={styles.last} data-testid="settings-last-change">
              <strong className={styles.strong}>{tashkentDateTime(last.at)}</strong>
              <br />
              {lastTail(last)}
            </p>
          </>
        ) : null}
        <Link to={AUDIT_PATH} className={styles.auditLink}>{t('fs.auditLog')}<ChevronRight aria-hidden /></Link>
      </div>
    </nav>
  );
}

function SectionMenu({ current, onPick }: { current: string; onPick: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      {SETTINGS_GROUPS.map((group, index) => (
        <Fragment key={group.id}>
          <p className={styles.menuGroup} data-first={index === 0 || undefined}>{t(group.title)}</p>
          <ul className={styles.list}>
            {group.sections.map((section) => {
              const selected = section.slug === current;
              return (
                <li key={section.slug}>
                  <Link to={sectionPath(section.slug)} className={styles.menuLink} aria-current={selected ? 'page' : undefined} onClick={onPick}>
                    <SectionLinkBody section={section} />
                    {section.external ? (
                      <>
                        <ArrowUpRight className={styles.menuExternal} aria-hidden />
                        <span className={styles.srOnly}>{t('fs.externalSr')}</span>
                      </>
                    ) : null}
                    {selected ? <Check className={styles.menuCheck} aria-hidden /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Fragment>
      ))}
    </>
  );
}

/**
 * Planshet va tor desktop: tanlov tugmasi va ostida bo'limlar ro'yxati (popover, 420 px); telefon — pastdan
 * varaq (R7). Tashqariga bosish va Escape yopadi.
 */
export function SectionPicker({ group, section, phone }: { group: SettingsGroup; section: SettingsSection; phone: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || phone) return undefined;
    const onPointer = (event: PointerEvent) => {
      if (wrapRef.current && event.target instanceof Node && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, phone]);

  return (
    <div className={styles.pickerWrap} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.picker}
        aria-expanded={open}
        aria-haspopup={phone ? 'dialog' : 'true'}
        onClick={() => setOpen((value) => !value)}
        data-testid="settings-picker"
      >
        <span className={styles.pickerText}>
          <span className={styles.pickerLabel}>{t('fs.picker.label', { group: t(group.title) })}</span>
          <span className={styles.pickerName}>{t(section.name)}</span>
        </span>
        {phone ? null : <span className={styles.pickerCount}>{t('fs.picker.count', { count: SECTION_COUNT })}</span>}
        <span className={styles.pickerChevron} aria-hidden><ChevronDown /></span>
      </button>
      {open && !phone ? (
        <nav className={styles.popover} aria-label={t('fs.sectionsNav')} data-testid="settings-popover">
          <SectionMenu current={section.slug} onPick={() => setOpen(false)} />
        </nav>
      ) : null}
      {phone ? (
        <Dialog
          open={open}
          title={t('fs.sectionsNav')}
          description={t('fs.sheet.hint', { count: SECTION_COUNT })}
          icon={<ChevronDown />}
          tone="neutral"
          onClose={() => setOpen(false)}
          testId="settings-sheet"
        >
          <nav className={styles.sheetList} aria-label={t('fs.sectionsNav')}>
            <SectionMenu current={section.slug} onPick={() => setOpen(false)} />
          </nav>
        </Dialog>
      ) : null}
    </div>
  );
}

/** Planshet va telefon: «Bo‘lim haqida» — kim o'zgartiradi, oxirgi o'zgarish, «Audit jurnali». */
export function SectionAbout({ last }: { last: LastChangeInfo | null }) {
  const { t } = useTranslation();
  return (
    <aside className={styles.about} aria-label={t('fs.about')} data-testid="settings-about">
      <div className={styles.aboutGrid}>
        <div className={styles.aboutCol}><WhoChanges /></div>
        {last ? (
          <div className={styles.aboutCol}>
            <p className={styles.label}>{t('fs.lastChange')}</p>
            <p className={styles.last}>
              <strong className={styles.strong}>{tashkentDateTime(last.at)}</strong> · {lastTail(last)}
            </p>
          </div>
        ) : null}
      </div>
      <Link to={AUDIT_PATH} className={styles.auditLink}>{t('fs.auditLog')}<ChevronRight aria-hidden /></Link>
    </aside>
  );
}
