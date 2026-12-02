import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, ResponsiveContainer } from 'recharts';
import AppIcon from '@components/AppIcon';
import { Button } from '@components/common/Button';
import PaymentErrorActions from '@components/PaymentErrorActions';
import { EnrolmentService } from '@services';
import type { Enrolment } from '@services/enrolment';
import {
  getPaymentErrorGuidance,
  isRetryDisabledForError,
  mapPaymentApiError,
  type PaymentUiError,
} from '@utils/paymentErrors';

type SkillEntry = {
  skill: string;
  score: number;
  max: number;
  cefr: string;
  feedback: string;
  subskills: { name: string; score: number }[];
};
type ScoreChange = { from: number; to: number };
type Report = {
  name: string;
  productName: string;
  date: string;
  certId: string;
  overall: number;
  cefr: string;
  skills: SkillEntry[];
  cancelled?: boolean;
  cancelReason?: string;
  scoreChanges?: {
    updatedOn?: string;
    overall?: ScoreChange;
    skills?: { skill: string; from: number; to: number }[];
  };
};

type BackendResultPayload = {
  certId?: string;
  overall?: number;
  cefr?: string;
  skills?: SkillEntry[];
  cancelled?: boolean;
  cancelReason?: string;
  scoreChanges?: Report['scoreChanges'];
};

type EnrolmentWithResult = Enrolment & {
  result?: BackendResultPayload;
};

function getResultsLoadErrorCopy(error: PaymentUiError): {
  message: string;
  guidance: string | null;
} {
  switch (error.kind) {
    case 'unauthorized':
      return {
        message: 'Your session has expired. Please sign in again to view your results.',
        guidance: 'Sign in again to refresh your session before viewing your results.',
      };
    case 'duplicate-account':
      return {
        message:
          'You already have another verified account with the IDP English Test platform. Please sign in to your primary account to view your results, or contact support@idpenglishtest.com for assistance.',
        guidance: getPaymentErrorGuidance(error),
      };
    case 'network':
      return {
        message:
          'We could not reach the test results service. Please check your internet connection and try again.',
        guidance: null,
      };
    case 'rate-limit':
      return {
        message:
          'Too many requests were made in a short time. Please wait a moment before trying again.',
        guidance: 'Please pause briefly before trying again, or return to your dashboard.',
      };
    default:
      return {
        message:
          'We could not load your test results right now. Please try again in a moment or return to your dashboard.',
        guidance: null,
      };
  }
}

const CEFR_DESC: Record<string, string> = {
  A1: 'Beginner',
  A2: 'Elementary',
  B1: 'Intermediate',
  B2: 'Upper Intermediate',
  C1: 'Advanced',
  C2: 'Mastery',
};

function ScoreChangeChip({ label, from, to }: { label: string; from: number; to: number }) {
  return (
    <div className="flex items-center gap-1.75 px-[11px] py-1.5 rounded-lg bg-[#eef8ef] border border-[#a9d5ad]">
      <span className="text-[12px] font-black text-[#232d3f]">{label}</span>
      <span className="text-[13px] font-black text-[#55657b]">{from}</span>
      <span className="text-[12px] text-[#55657b]">→</span>
      <span className="text-[13px] font-black text-[#216B27]">{to}</span>
      <span className="text-[12px] font-black text-[#216B27]">+{to - from}</span>
    </div>
  );
}

function SkillCard({
  skill,
  active,
  onClick,
  prevScore,
}: {
  skill: SkillEntry;
  active: boolean;
  onClick: () => void;
  prevScore?: number;
}) {
  const delta = prevScore !== undefined ? skill.score - prevScore : null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`w-full text-left px-[18px] py-4 rounded-[12px] border-2 transition-all cursor-pointer ${
        active
          ? 'border-[#EB7900] bg-[#fff3ea]'
          : 'border-[#dde2e7] bg-white hover:border-[#EB7900]/[0.3]'
      }`}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-[14px] font-black text-[#232d3f]">
          {skill.skill}
        </span>
        <span
          className={`text-[12px] font-black px-[10px] py-1 rounded-full ${
            active
              ? 'bg-[#EB7900] text-white'
              : 'bg-[#f5f5f5] text-[#232d3f]'
          }`}
        >
          {skill.cefr}
        </span>
      </div>
      <div className="flex items-end gap-2 mb-3">
        <span className="text-[28px] font-black text-[#232d3f] leading-[1]">
          {skill.score}
        </span>
        <span className="text-[13px] text-[#55657b] pb-0.75">
          /{skill.max}
        </span>
      </div>
      {delta !== null && delta > 0 && prevScore !== undefined ? (
        <div className="flex items-center gap-1.75 mb-2.5 px-[9px] py-1.75 rounded-lg bg-[#eef8ef] border border-[#a9d5ad]">
          <span className="text-[12px] text-[#232d3f] font-black">
            Score updated
          </span>
          <span className="text-[13px] font-black text-[#55657b]">
            {prevScore}
          </span>
          <span className="text-[12px] text-[#55657b]">→</span>
          <span className="text-[13px] font-black text-[#216B27]">{skill.score}</span>
          <span className="ml-auto text-[12px] font-black text-[#216B27]">
            +{delta}
          </span>
        </div>
      ) : (
        <div className="mb-2" />
      )}
    </button>
  );
}

export default function Results() {
  const [activeReport, setActiveReport] = useState(0);
  const [active, setActive] = useState(0);
  const [enrolments, setEnrolments] = useState<Enrolment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<PaymentUiError | null>(null);
  const isMountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const requestIdRef = useRef(0);
  const loadErrorRef = useRef<HTMLDivElement | null>(null);

  const loadEnrolments = useCallback(async () => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    const requestId = ++requestIdRef.current;

    if (isMountedRef.current) {
      setIsLoading(true);
      setLoadError(null);
    }

    try {
      const data = await EnrolmentService.getEnrolments();
      if (!isMountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      setEnrolments(data || []);
    } catch (error) {
      if (!isMountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      setLoadError(mapPaymentApiError(error));
      setEnrolments([]);
    } finally {
      if (requestId === requestIdRef.current) {
        inFlightRef.current = false;
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadEnrolments();
    return () => {
      isMountedRef.current = false;
      inFlightRef.current = false;
    };
  }, [loadEnrolments]);

  useEffect(() => {
    if (!isLoading && loadError) {
      loadErrorRef.current?.focus();
    }
  }, [isLoading, loadError]);

  // Transform real enrolments to Report format
  const transformedReports: Report[] = enrolments
    .filter((e) => e.status === 'COMPLETED' && (e as EnrolmentWithResult).result)
    .map((e) => {
      const result = (e as EnrolmentWithResult).result!;
      return {
        name: `${e.userProfile?.givenName} ${e.userProfile?.familyName}`.trim(),
        productName: e.product?.name || 'IDP English Test',
        date: new Date(e.enrolmentDateTime).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }),
        certId: result.certId || '—',
        overall: result.overall || 0,
        cefr: result.cefr || '—',
        skills: result.skills || [],
        cancelled: result.cancelled || false,
        cancelReason: result.cancelReason,
        scoreChanges: result.scoreChanges,
      };
    });

  // Show loading state
  if (isLoading) {
    return (
      <>
        <div className="max-w-[920px] mx-auto pb-12">
          <p
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="text-center text-[14px] text-[#55657b]"
          >
            Loading your results...
          </p>
        </div>
      </>
    );
  }

  if (loadError) {
    const { message, guidance } = getResultsLoadErrorCopy(loadError);
    return (
      <div className="max-w-[920px] mx-auto pb-12">
        <div
          ref={loadErrorRef}
          tabIndex={-1}
          role="alert"
          aria-labelledby="results-load-error-heading"
          className="bg-white rounded-[16px] border-[1.5px] border-red-200 px-8 py-10 max-w-[560px] mx-auto mt-6 focus:outline-none"
        >
          <h1 id="results-load-error-heading" className="text-[20px] font-black text-[#232d3f] mb-2">
            Unable to load results
          </h1>
          <p className="text-[14px] text-[#55657b] leading-relaxed mb-3">{message}</p>
          {guidance && (
            <p className="text-[13px] text-[#55657b] leading-relaxed mb-4">{guidance}</p>
          )}
          <div className="flex flex-wrap items-center gap-3 mt-4">
            {!isRetryDisabledForError(loadError) && (
              <Button
                type="button"
                variant="primary"
                size="medium"
                onClick={() => void loadEnrolments()}
              >
                Try again
              </Button>
            )}
            <PaymentErrorActions
              kind={loadError.kind}
              showDashboardLink
              showSupportLink={loadError.kind === 'duplicate-account'}
              className="flex flex-wrap items-center gap-3"
            />
            {loadError.kind === 'unauthorized' && (
              <Link
                to="/dashboard"
                className="text-xs font-bold text-brand-primary underline hover:text-brand-primary-hover"
              >
                Go to dashboard <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const hasResults = transformedReports.length > 0;
  const hasCompletedWithoutResult = !hasResults && enrolments.some((e) => e.status === 'COMPLETED');
  const report = hasResults ? transformedReports[activeReport] : null;
  const skillData = report?.skills || [];
  const sortedSkills = skillData
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => a.entry.skill.localeCompare(b.entry.skill));
  const radarData = skillData.map((s) => ({
    subject: s.skill,
    score: Math.round((s.score / s.max) * 100),
  }));
  const skill = skillData[active] || skillData[0];

  const selectReport = (index: number) => {
    if (index !== activeReport) {
      setActiveReport(index);
      setActive(0);
    }
  };

  return (
    <>
      <div className="max-w-[920px] mx-auto pb-12">
        {!hasResults ? (
          // EMPTY STATE
          <>
            <div className="bg-white rounded-[20px] border-2 border-[#dde2e7] px-8 py-12 text-center">
              <div className="flex justify-center mb-6">
                <div className="w-16 h-16 rounded-full bg-[#fff3ea] flex items-center justify-center">
                  <AppIcon name="results" size={32} />
                </div>
              </div>
              <h2 className="text-[20px] font-black text-[#232d3f] mb-2">
                {hasCompletedWithoutResult ? 'Results not yet available' : 'No results yet'}
              </h2>
              <p className="text-[14px] text-[#55657b] mb-8 max-w-[480px] mx-auto leading-relaxed">
                {hasCompletedWithoutResult
                  ? 'You have a completed IDP English Test, and your official result is not available to view here yet. Check your dashboard for your latest test status.'
                  : 'Once you complete an IDP English Test, your overall score, skill breakdown and certificate will be available here.'}
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                {hasCompletedWithoutResult ? (
                  <>
                    <Link
                      to="/dashboard"
                      className="px-6 py-3 rounded-lg bg-[#EB7900] text-white text-[13px] font-bold no-underline whitespace-nowrap"
                    >
                      Back to dashboard
                    </Link>
                    <Link
                      to="/book"
                      className="px-6 py-3 rounded-lg bg-white text-[#232d3f] border border-[#dde2e7] text-[13px] font-bold no-underline whitespace-nowrap hover:border-[#EB7900] transition"
                    >
                      Purchase a test
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to="/book"
                      className="px-6 py-3 rounded-lg bg-[#EB7900] text-white text-[13px] font-bold no-underline whitespace-nowrap"
                    >
                      Purchase a test
                    </Link>
                    <Link
                      to="/practice"
                      className="px-6 py-3 rounded-lg bg-[#EB7900] text-white text-[13px] font-bold no-underline whitespace-nowrap hover:bg-[#d96e00] transition"
                    >
                      Practice for free
                    </Link>
                  </>
                )}
              </div>
            </div>
          </>
        ) : report ? (
          // RESULTS VIEW
          <>
            <div className="mb-7">
              <div className="flex flex-col gap-2.5">
                {transformedReports.map((r, i) => {
                  const isActive = i === activeReport;
                  return (
                    <div
                      key={`${r.date}-${r.certId}`}
                      role="button"
                      tabIndex={isActive ? -1 : 0}
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => selectReport(i)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectReport(i);
                        }
                      }}
                      className={`rounded-[14px] border-2 px-5 py-4 flex items-center justify-between cursor-pointer transition-all ${
                        isActive
                          ? 'bg-[#fff3ea] border-[#EB7900]'
                          : 'bg-white border-[#dde2e7] hover:border-[#EB7900]/[0.3]'
                      }`}
                      onMouseEnter={(e) => {
                        if (!isActive) e.currentTarget.style.borderColor = '#EB7900/[0.3]';
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) e.currentTarget.style.borderColor = '#dde2e7';
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 border-[1.5px] ${
                            isActive
                              ? 'bg-white border-[#EB7900]/[0.2]'
                              : 'bg-[#f5f5f5] border-[#dde2e7]'
                          } text-[#EB7900]`}
                        >
                          <AppIcon name="document" size={18} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[15px] font-black text-[#232d3f]">
                              {r.productName}
                            </span>
                            {r.cancelled ? (
                              <span className="text-[11px] font-black px-2.25 py-0.75 rounded-full bg-[#fce4ec] text-[#a61f1f] border border-[#e58d8d]">
                                CANCELLED
                              </span>
                            ) : (
                              <span className="text-[11px] font-black px-2.25 py-0.75 rounded-full bg-[#e8f5e9] text-[#216B27] border border-[#8fc795]">
                                COMPLETED
                              </span>
                            )}
                          </div>
                          <p className="text-[13px] text-[#44546A] font-medium">
                            {r.name} · {r.date}
                          </p>
                          {r.cancelReason && (
                            <p className="text-[12px] text-[#c62828] font-semibold mt-0.75">
                              Reason(s): {r.cancelReason}
                            </p>
                          )}
                          {r.scoreChanges && (
                            <div className="mt-1.5 flex gap-2 flex-wrap items-center">
                              <span className="text-[12px] font-black px-3 py-1.5 rounded-full bg-[#216B27] text-white tracking-wider">
                                ✓ Score updated {r.scoreChanges.updatedOn}
                              </span>
                              {r.scoreChanges.overall && (
                                <ScoreChangeChip
                                  label="Overall"
                                  from={r.scoreChanges.overall.from}
                                  to={r.scoreChanges.overall.to}
                                />
                              )}
                              {r.scoreChanges.skills?.map((sc) => (
                                <ScoreChangeChip
                                  key={sc.skill}
                                  label={sc.skill}
                                  from={sc.from}
                                  to={sc.to}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[14px] font-black whitespace-nowrap ${
                          isActive ? 'text-[#216B27]' : 'text-[#EB7900]'
                        }`}
                      >
                        {isActive ? '✓ Current report' : 'View report →'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex-1">
              <div className="flex flex-col md:flex-row items-start md:items-center gap-3 mt-2">
                <h1 className="text-[24px] font-black text-[#232d3f]">
                  English Proficiency Report
                </h1>
                {report.scoreChanges && (
                  <span className="text-[12px] font-black px-2.75 py-1.25 rounded-full bg-[#e8f5e9] text-[#216B27] border border-[#8fc795] whitespace-nowrap">
                    Score updated {report.scoreChanges.updatedOn}
                  </span>
                )}
              </div>
              <p className="text-[14px] text-[#44546A] font-medium mt-1">
                {report.name} · Test Date: {report.date} · Assessment ID: {report.certId}
              </p>
            </div>
            <button
              type="button"
              disabled={!!report.cancelled}
              className="px-5 py-2.5 rounded-lg text-[13px] font-bold text-white whitespace-nowrap disabled:bg-[#e0e0e0] disabled:text-[#bdbdbd] disabled:cursor-not-allowed bg-[#EB7900]"
            >
              Download official certificate
            </button>

            {/* Overall + Radar */}
            <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 mb-5">
              <div
                className={`rounded-[20px] px-[26px] py-[30px] text-center ${
                  report.cancelled
                    ? 'bg-[#f5f5f5] border-[1.5px] border-[#e0e0e0] text-[#bdbdbd]'
                    : 'bg-[#EB7900] text-white shadow-[0_14px_30px_rgba(35,45,63,0.14)]'
                }`}
              >
                <p className="text-[13px] font-black opacity-98 uppercase tracking-[0.13em] mb-3.5">
                  Overall Score
                </p>
                {report.cancelled ? (
                  <div className="text-[28px] font-black text-[#bdbdbd] mb-3">
                    —
                  </div>
                ) : (
                  <>
                    {report.scoreChanges?.overall && (
                      <div className="text-[12px] font-black px-3 py-1.5 rounded-full bg-[rgba(99,48,0,0.24)] border border-[rgba(255,255,255,0.6)] inline-block mb-4.5 tracking-[0.02em] whitespace-nowrap">
                        Score updated {report.scoreChanges.updatedOn}
                      </div>
                    )}
                    <div className="text-[76px] font-black leading-[0.95]">
                      {report.overall}
                    </div>
                    <div className="text-base opacity-96 mt-2 mb-5">/120</div>
                    {report.scoreChanges?.overall && (
                      <div className="flex items-center justify-center gap-1.75 mb-5 px-3 py-2.25 rounded-lg bg-[rgba(99,48,0,0.28)] border border-[rgba(255,255,255,0.55)] whitespace-nowrap">
                        <span className="text-[12px] opacity-90">Before</span>
                        <span className="text-[15px] font-black">
                          {report.scoreChanges.overall.from}
                        </span>
                        <span className="text-[12px] opacity-80]">→</span>
                        <span className="text-[12px] opacity-90">After</span>
                        <span className="text-[15px] font-black">
                          {report.scoreChanges.overall.to}
                        </span>
                        <span className="text-[12px] font-black">
                          +{report.scoreChanges.overall.to - report.scoreChanges.overall.from}
                        </span>
                      </div>
                    )}
                    <div className="text-[25px] font-black bg-[rgba(99,48,0,0.3)] rounded-full px-5.5 py-1.75 inline-block">
                      {report.cefr}
                    </div>
                    <div className="text-sm opacity-98 mt-2.5">
                      {CEFR_DESC[report.cefr]}
                    </div>
                  </>
                )}
                {report.cancelled && (
                  <div className="mt-2.5">
                    <div className="text-[12px] text-[#c62828] font-bold">Test cancelled</div>
                    {report.cancelReason && (
                      <div className="text-[12px] text-[#a61f1f] mt-1">
                        Reason(s): {report.cancelReason}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="bg-white rounded-[16px] border-[1.5px] border-[#dde2e7] px-6 py-5 flex flex-col min-h-[410px] md:min-h-[330px]">
                <p className="text-[12px] font-bold text-[#55657b] uppercase tracking-[0.08em] mb-1">
                  Skill Profile
                </p>
                <div className="flex-1 flex items-center justify-center min-h-[330px] md:min-h-[290px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart
                      data={radarData}
                      outerRadius="72%"
                      margin={{ top: 28, right: 60, bottom: 28, left: 60 }}
                    >
                      <PolarGrid stroke="#e0e0e0" />
                      <PolarAngleAxis
                        dataKey="subject"
                        tick={{ fontSize: 13, fontFamily: 'Inter', fontWeight: 700, fill: '#44546A' }}
                      />
                      <Radar
                        dataKey="score"
                        stroke="#EB7900"
                        fill="#EB7900"
                        fillOpacity={0.15}
                        strokeWidth={2.5}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Skill selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
              {sortedSkills.map(({ entry: s, index: i }) => {
                const change = report.scoreChanges?.skills?.find((sc) => sc.skill === s.skill);
                return (
                  <SkillCard
                    key={s.skill}
                    skill={s}
                    active={i === active}
                    onClick={() => setActive(i)}
                    prevScore={change?.from}
                  />
                );
              })}
            </div>

            {/* Detail panel */}
            {skill && (
              <div className="bg-white rounded-[16px] border-[1.5px] border-[#dde2e7] px-8 py-7 mb-5">
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-6">
                  <h2 className="text-[18px] font-black text-[#232d3f]">
                    {skill.skill}
                  </h2>
                  <span className="text-[13px] font-bold px-3 py-1 rounded-full bg-[#fff3ea] text-[#EB7900] border-[1.5px] border-[#EB79000040]">
                    {skill.cefr} — {CEFR_DESC[skill.cefr] ?? 'Not available'}
                  </span>
                </div>
                <div>
                  <p className="text-[13px] font-bold text-[#55657b] uppercase tracking-[0.06em] mb-3">
                    Feedback
                  </p>
                  <p className="text-[14px] text-[#55657b] leading-relaxed">
                    {skill.feedback}
                  </p>
                </div>
              </div>
            )}

            {/* Additional Results Service */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-6 px-6 py-5 rounded-[16px] bg-[#232d3f] text-white">
              <p className="text-[14px] font-bold">Additional Results Service</p>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={!!report.cancelled}
                  className="px-5 py-2.5 rounded-lg border-none whitespace-nowrap text-[13px] font-bold text-white disabled:bg-[rgba(255,255,255,0.1)] disabled:text-[rgba(255,255,255,0.3)] disabled:cursor-not-allowed bg-[#EB7900] w-full sm:w-auto"
                >
                  Request Score Review
                </button>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
