import type { ComponentType } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { SignUpProps } from '@components/auth/SignUp/SignUp';

function isoDate(yearsAgo: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - yearsAgo);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

describe('SignUp with configured VITE_MIN_TEST_TAKER_AGE_YEARS', () => {
  const originalMinAgeEnv = process.env.VITE_MIN_TEST_TAKER_AGE_YEARS;
  let ConfiguredSignUp: ComponentType<SignUpProps>;

  beforeAll(async () => {
    process.env.VITE_MIN_TEST_TAKER_AGE_YEARS = '21';
    const mod = await import('@components/auth/SignUp/SignUp');
    ConfiguredSignUp = mod.SignUp;
  });

  afterAll(() => {
    if (originalMinAgeEnv === undefined) {
      delete process.env.VITE_MIN_TEST_TAKER_AGE_YEARS;
    } else {
      process.env.VITE_MIN_TEST_TAKER_AGE_YEARS = originalMinAgeEnv;
    }
  });

  it('enforces the configured minimum age without rendering an initial notice banner', () => {
    const onSubmit = jest.fn();
    render(
      <MemoryRouter initialEntries={['/signup']}>
        <ConfiguredSignUp onSubmit={onSubmit} />
      </MemoryRouter>
    );

    expect(screen.queryByText(/21\+ requirement:/i)).not.toBeInTheDocument();

    fireEvent.change(document.getElementById('first-name') as HTMLElement, {
      target: { value: 'Agnes' },
    });
    fireEvent.change(document.getElementById('last-name') as HTMLElement, {
      target: { value: 'Lee' },
    });
    fireEvent.change(document.getElementById('email') as HTMLElement, {
      target: { value: 'agnes@example.com' },
    });
    fireEvent.change(document.getElementById('password') as HTMLElement, {
      target: { value: 'ValidPassword1' },
    });
    fireEvent.change(document.getElementById('dob') as HTMLElement, {
      target: { value: isoDate(20) },
    });

    expect(
      screen.getByText(/you must be at least 21 years old to register independently/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /parent or guardian details/i })).toBeInTheDocument();

    const form = (document.getElementById('email') as HTMLElement).closest('form');
    if (!form) throw new Error('Sign up form not found');
    fireEvent.submit(form);

    expect(
      screen.getByText('Please complete all required parent or guardian details to continue.')
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
