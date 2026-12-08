import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export interface ComboboxOption {
  label: string;
  value: string;
}

export interface ComboboxProps {
  id: string;
  name: string;
  label: string;
  options: ComboboxOption[];
  initialValue?: string;
}

export function Combobox({ id, name, label, options, initialValue }: ComboboxProps) {
  const [selectedOption, setSelectedOption] = useState<ComboboxOption | null>(
    () => options.find((option) => option.value === initialValue) ?? null
  );
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);
  const filteredOptions = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  );
  const labelId = `${id}-label`;
  const listboxId = `${id}-listbox`;

  useEffect(() => {
    setSelectedOption(options.find((option) => option.value === initialValue) ?? null);
  }, [initialValue, options]);

  useEffect(() => {
    if (activeIndex < 0) return;
    const activeOption = listboxRef.current?.children.item(activeIndex) as HTMLElement | null;
    activeOption?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  const openDropdown = () => {
    setIsOpen(true);
    setQuery('');
    setActiveIndex(-1);
    inputRef.current?.setCustomValidity('');
  };

  const selectOption = (option: ComboboxOption) => {
    setSelectedOption(option);
    setQuery('');
    setIsOpen(false);
    setActiveIndex(-1);
    inputRef.current?.setCustomValidity('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) openDropdown();
      setActiveIndex((current) =>
        filteredOptions.length === 0
          ? -1
          : current < 0
            ? 0
            : (current + 1) % filteredOptions.length
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) openDropdown();
      setActiveIndex((current) =>
        filteredOptions.length === 0
          ? -1
          : current <= 0
            ? filteredOptions.length - 1
            : current - 1
      );
    } else if (event.key === 'Enter' && isOpen) {
      event.preventDefault();
      if (activeIndex >= 0 && activeIndex < filteredOptions.length) {
        selectOption(filteredOptions[activeIndex]);
      }
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      setIsOpen(false);
      setQuery('');
      setActiveIndex(-1);
      inputRef.current?.setCustomValidity('');
    }
  };

  return (
    <div className="flex flex-col">
      <label id={labelId} htmlFor={id} className="mb-1.75 text-[11px] font-bold text-slate uppercase tracking-[0.06em]">
        {label}
      </label>
      <div className="relative w-full">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          placeholder={`Search ${label.toLocaleLowerCase()}...`}
          value={isOpen ? query : selectedOption?.label ?? query}
          required={!selectedOption}
          aria-required="true"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-activedescendant={
            isOpen && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined
          }
          aria-invalid={query && query !== selectedOption?.label ? 'true' : undefined}
          onFocus={openDropdown}
          onClick={() => {
            if (!isOpen) openDropdown();
          }}
          onBlur={() => {
            setIsOpen(false);
            if (selectedOption) {
              setQuery('');
              inputRef.current?.setCustomValidity('');
            }
          }}
          onChange={(event) => {
            const nextQuery = event.currentTarget.value;
            const matches = options.filter((option) =>
              option.label.toLocaleLowerCase().includes(nextQuery.trim().toLocaleLowerCase())
            );
            setQuery(nextQuery);
            setIsOpen(true);
            setActiveIndex(matches.length > 0 ? 0 : -1);
            event.currentTarget.setCustomValidity(
              nextQuery === selectedOption?.label ? '' : 'Select an option from the list.'
            );
          }}
          onKeyDown={handleKeyDown}
          className="w-full px-3.5 py-3 pr-10 border-[1.5px] border-border-alt rounded-lg bg-white text-[13px] text-ink font-sans focus:outline-none focus:border-brand-primary"
        />
        {isOpen && (
          <>
            {query && (
              <button
                type="button"
                aria-label={`Clear ${label.toLocaleLowerCase()} search`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setQuery('');
                  setActiveIndex(-1);
                  inputRef.current?.setCustomValidity('');
                }}
                className="absolute right-8 top-1/2 -translate-y-1/2 border-none bg-transparent text-slate cursor-pointer"
              >
                ×
              </button>
            )}
            <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate">
              ▾
            </span>
            <ul
              id={listboxId}
              ref={listboxRef}
              role="listbox"
              aria-labelledby={labelId}
              className="absolute left-0 right-0 top-full z-30 mt-1 max-h-[8.5rem] overflow-y-auto rounded-lg border-[1.5px] border-border-alt bg-white py-1 shadow-lg"
            >
              {filteredOptions.map((option, index) => (
                <li
                  id={`${id}-option-${index}`}
                  key={`${option.value}-${option.label}`}
                  role="option"
                  aria-selected={activeIndex === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectOption(option)}
                  className={`cursor-pointer px-3.5 py-2 text-[13px] text-ink ${
                    activeIndex === index ? 'bg-brand-primary/10' : 'hover:bg-slate/10'
                  }`}
                >
                  {option.label}
                </li>
              ))}
            </ul>
            {filteredOptions.length === 0 && (
              <p role="status" className="absolute left-0 right-0 top-full z-30 mt-1 rounded-lg border border-border-alt bg-white px-3.5 py-3 text-[13px] text-slate shadow-lg">
                No options found.
              </p>
            )}
          </>
        )}
        <input type="hidden" name={name} value={selectedOption?.value ?? ''} />
      </div>
    </div>
  );
}

export default Combobox;
