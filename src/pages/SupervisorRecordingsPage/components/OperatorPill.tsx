import { Popover } from 'antd';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from './CallsList.module.css';

export interface OperatorOption {
  id: string;
  name: string;
  /** Tanlangan davrdagi qo'ng'iroqlar; noma'lum — null. */
  count: number | null;
}

interface OperatorChoice {
  value: string | null;
  options: readonly OperatorOption[];
  /** «Barchasi 312 ta» — hamma operator qo'ng'iroqlari. */
  total: number | null;
  /** Son bugungi kun uchunmi: 0 bo'lsa «bugun yo‘q», aks holda «yo‘q». */
  today: boolean;
}

interface OperatorPillProps extends OperatorChoice {
  onChange: (id: string | null) => void;
}

const normalize = (text: string) => text.toLocaleLowerCase('uz').replace(/[‘’ʻʼ`']/g, "'");

/**
 * «Operator: Shohruh M.» (nazoratchi-yozuvlar.holatlar 1): qidiruvli ro'yxat — 300 kenglik, har operator yonida
 * davrdagi qo'ng'iroqlar soni. Tanlangan bo'lsa pill faol (ko'k) va «✕» filtrni tozalaydi.
 */
export function OperatorPill({ value, options, total, today, onChange }: OperatorPillProps) {
  const { t } = useTranslation();
  const search = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.id === value) ?? null;
  const label = t('nrec.f.operator');
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <span className={styles.pill} data-active={selected ? true : undefined} data-testid="calls-operator-filter">
      <Popover
        open={open}
        trigger="click"
        placement="bottomLeft"
        arrow={false}
        destroyOnHidden
        rootClassName={styles.popover}
        afterOpenChange={(visible) => { if (visible) search.current?.focus({ preventScroll: true }); }}
        content={(
          <OperatorList
            value={value}
            options={options}
            total={total}
            today={today}
            inputRef={search}
            onChoose={(id) => {
              onChange(id);
              close();
            }}
            onEscape={close}
          />
        )}
        onOpenChange={setOpen}
      >
        <button ref={trigger} type="button" className={styles.pillButton} aria-haspopup="listbox" aria-expanded={open}>
          <span className={styles.pillLabel}>{label}:</span>
          <span className={styles.pillValue}>{selected?.name ?? t('nrec.f.all')}</span>
          {selected ? null : <ChevronDown className={styles.pillChevron} aria-hidden />}
        </button>
      </Popover>
      {selected ? (
        <button type="button" className={styles.pillClear} aria-label={t('nrec.f.clear', { name: label })} title={t('nrec.f.clear', { name: label })} onClick={() => onChange(null)}>
          <X aria-hidden />
        </button>
      ) : null}
    </span>
  );
}

interface OperatorListProps extends OperatorChoice {
  onChoose: (id: string | null) => void;
  onEscape?: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  /** Telefon varag'i (holatlar 20): qatorlar 48, qidiruv 44, shrift 16. */
  sheet?: boolean;
}

/** Operatorlar ro'yxati qidiruv bilan: «Barchasi» va har operator, soni bilan; ↑↓ va Enter bilan tanlanadi. */
export function OperatorList({ value, options, total, today, onChoose, onEscape, inputRef, sheet = false }: OperatorListProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(() => (value ? Math.max(0, options.findIndex((option) => option.id === value) + 1) : 0));
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const items: Array<OperatorOption & { all?: boolean }> = [
    ...(words.length ? [] : [{ id: '', name: t('nrec.f.all'), count: total, all: true }]),
    ...options.filter((option) => words.every((word) => normalize(option.name).includes(word))),
  ];
  const countText = (count: number | null) => {
    if (count === null) return '';
    if (count === 0) return today ? t('nrec.f.noneToday') : t('nrec.f.none');
    return t('nrec.f.count', { count });
  };
  const choose = (item: OperatorOption & { all?: boolean }) => onChoose(item.all ? null : item.id);
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => (items.length ? (index + step + items.length) % items.length : 0));
    } else if (event.key === 'Enter' && items[active]) {
      event.preventDefault();
      choose(items[active]);
    } else if (event.key === 'Escape' && onEscape) {
      event.preventDefault();
      onEscape();
    }
  };

  return (
    <div className={styles.menu} data-sheet={sheet || undefined}>
      <div className={styles.menuSearch}>
        <Search aria-hidden />
        <input
          ref={inputRef}
          type="search"
          aria-label={t('nrec.f.operatorSearchLabel')}
          placeholder={t('nrec.f.operatorSearch')}
          aria-controls={listId}
          aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKey}
        />
      </div>
      {items.length ? (
        <ul id={listId} role="listbox" aria-label={t('nrec.f.operator')} className={styles.menuList}>
          {items.map((item, index) => {
            const current = item.all ? !value : item.id === value;
            return (
              <li
                key={item.id || 'all'}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={current}
                data-active={index === active || undefined}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(item)}
              >
                <span className={styles.menuCheck} aria-hidden>{current ? <Check /> : null}</span>
                <span className={styles.menuName}>{item.name}</span>
                <span className={styles.menuCount}>{countText(item.count)}</span>
              </li>
            );
          })}
        </ul>
      ) : <p className={styles.menuEmpty} role="status">{t('nrec.f.operatorEmpty', { query: query.trim() })}</p>}
    </div>
  );
}
