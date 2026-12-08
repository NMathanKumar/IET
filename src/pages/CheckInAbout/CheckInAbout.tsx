import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AppIcon from '@components/AppIcon';
import { Combobox, type ComboboxOption } from '@components/common';
import { COUNTRIES, COUNTRY_CODES } from '@constants/countries';
import { LANGUAGES, LANGUAGE_CODES } from '@constants/languages';
import { EnrolmentService } from '@services';
import { ApiError } from '@services/apiClient';
import { getCheckInEnrolment } from '@utils/checkIn';

// Never show raw API or validation messages (e.g. schema patterns) to the test taker.
function toFriendlySaveError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0) {
      return "We couldn't reach our servers. Check your connection and try again.";
    }
    if (err.status === 400 || err.status === 422) {
      return "Some of your answers couldn't be saved. Check each field and try again.";
    }
  }
  return 'We could not save your answers. Please try again.';
}

// Values follow the API contract: ISO 3166-1 alpha-3 countries, ISO 639 languages,
// and an integer number of years (the lower bound of each range).
const RESIDENCE_COUNTRIES: ComboboxOption[] = [
  { label: 'Australia', value: 'AUS' },
  { label: 'New Zealand', value: 'NZL' },
  { label: 'Canada', value: 'CAN' },
  { label: 'United Kingdom', value: 'GBR' },
  { label: 'United States', value: 'USA' },
];

const COUNTRY_OPTIONS: ComboboxOption[] = COUNTRIES.map((country) => ({
  label: country,
  value: COUNTRY_CODES[country],
}));

const fieldOptions: Record<'residence' | 'education', ComboboxOption[]> = {
  residence: RESIDENCE_COUNTRIES,
  education: [
    { label: 'None', value: '0' },
    { label: 'Less than 1 year', value: '0' },
    { label: '1–2 years', value: '1' },
    { label: '3–5 years', value: '3' },
    { label: '6–10 years', value: '6' },
    { label: 'More than 10 years', value: '11' },
  ],
};

const LANGUAGE_OPTIONS: ComboboxOption[] = LANGUAGES.map((language) => ({
  label: language,
  value: LANGUAGE_CODES[language],
}));

export default function CheckInAbout() {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedDetails, setSavedDetails] = useState<{
    countryOfResidence: string;
    firstLanguage: string;
    yearsOfEnglishEducation: number;
    resultCountry: string;
  } | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(() => Boolean(getCheckInEnrolment()));

  useEffect(() => {
    const enrolmentId = getCheckInEnrolment();
    if (!enrolmentId) {
      setLoadingDetails(false);
      return;
    }

    let active = true;
    EnrolmentService.getEnrolments()
      .then((enrolments) => {
        if (!active) return;
        const enrolment = enrolments.find((item) => item.id === enrolmentId);
        setSavedDetails(enrolment?.checkInDetails ?? null);
      })
      .catch(() => {
        if (active) {
          setError('We could not load your saved answers. You can enter them again before continuing.');
        }
      })
      .finally(() => {
        if (active) setLoadingDetails(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const enrolmentId = getCheckInEnrolment();
    if (!enrolmentId) {
      setError('We could not tell which test this check-in is for. Start check-in from your dashboard.');
      return;
    }

    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      await EnrolmentService.updateCheckInDetails(enrolmentId, {
        countryOfResidence: String(form.get('countryOfResidence')),
        firstLanguage: String(form.get('firstLanguage')),
        yearsOfEnglishEducation: Number(form.get('englishEducation')),
        resultCountry: String(form.get('resultCountry')),
      });
      navigate('/check-in/identity');
    } catch (err) {
      setError(toFriendlySaveError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="max-w-[860px] mx-auto pb-12 px-4 sm:px-6 md:px-4">
        <div className="flex items-center gap-4 mb-6">
          <div className="inline-flex items-center justify-center w-[46px] h-[46px] flex-shrink-0 rounded-[10px] bg-brand-primary text-white shadow-[0_6px_16px_rgba(235,121,0,0.2)]">
            <AppIcon name="user" size={24} />
          </div>
          <div>
            <p className="mb-0.75 text-[10px] font-black text-brand-primary uppercase tracking-[0.09em]">Test check-in</p>
            <h1 className="mb-1 text-[26px] font-black text-ink">Tell us about yourself</h1>
            <span className="block text-[13px] text-slate">
              This information is collected to support research and service improvement only. It
              does not affect your test results
            </span>
          </div>
        </div>

        <div className="relative grid grid-cols-2 gap-0 mb-6">
          <div className="absolute top-4 left-1/4 right-1/4 h-0.5 bg-border-alt z-0" />
          <div className="relative z-10 flex flex-col items-center gap-1.25 text-slate">
            <span className="inline-flex items-center justify-center w-8 h-8 border-2 border-transparent rounded-full bg-brand-primary text-white text-[11px] font-black">1</span>
            <p className="text-[11px] font-bold">About you</p>
          </div>
          <div className="relative z-10 flex flex-col items-center gap-1.25 text-slate">
            <span className="inline-flex items-center justify-center w-8 h-8 border-2 border-border-alt rounded-full bg-white text-[11px] font-black">2</span>
            <p className="text-[11px] font-bold">Identity check</p>
          </div>
        </div>

        <form className="border-[1.5px] border-border-alt rounded-[16px] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.08)] p-7 md:p-7" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 gap-y-5 mb-0">
            <fieldset disabled={loadingDetails} className="contents">
              <Combobox
                id="countryOfResidence"
                name="countryOfResidence"
                label="Country of residence"
                options={fieldOptions.residence}
                initialValue={savedDetails?.countryOfResidence}
              />
              <Combobox
                id="firstLanguage"
                name="firstLanguage"
                label="First language"
                options={LANGUAGE_OPTIONS}
                initialValue={savedDetails?.firstLanguage}
              />
              <Combobox
                id="englishEducation"
                name="englishEducation"
                label="Years of education in English"
                options={fieldOptions.education}
                initialValue={
                  savedDetails ? String(savedDetails.yearsOfEnglishEducation) : undefined
                }
              />
              <Combobox
                id="resultCountry"
                name="resultCountry"
                label="Country where you plan to use your results"
                options={COUNTRY_OPTIONS}
                initialValue={savedDetails?.resultCountry}
              />
            </fieldset>
          </div>

          {error && (
            <p role="alert" className="mt-5 text-sm text-error">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-4 mt-7 pt-5.5 border-t border-border-alt md:flex-row flex-col-reverse md:items-center">
            <Link to="/dashboard" className="text-slate text-[12px] font-bold no-underline">Cancel</Link>
            <button type="submit" disabled={saving || loadingDetails} className="min-h-[42px] px-5 py-2.75 rounded-[10px] border-none bg-brand-primary text-white cursor-pointer text-[13px] font-black hover:opacity-90 transition-opacity w-full md:w-auto disabled:opacity-60 disabled:cursor-not-allowed">
              {saving ? 'Saving…' : 'Continue to identity check →'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
