import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PageHeader from '@components/common/PageHeader';

describe('PageHeader', () => {
  it('renders title and purchase link without optional props', () => {
    render(
      <MemoryRouter>
        <PageHeader title="Practice Tests" />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Practice Tests' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /purchase a test/i })).toHaveAttribute('href', '/book');
    expect(screen.queryByRole('link', { name: /back to dashboard/i })).not.toBeInTheDocument();
  });

  it('renders subtitle and back link when provided', () => {
    render(
      <MemoryRouter>
        <PageHeader
          title="Results"
          subtitle="View your completed tests"
          backTo="/dashboard"
          backLabel="Return home"
        />
      </MemoryRouter>
    );

    expect(screen.getByText('View your completed tests')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return home' })).toHaveAttribute('href', '/dashboard');
  });

  it('uses default backLabel when backTo is provided without backLabel', () => {
    render(
      <MemoryRouter>
        <PageHeader title="Settings" backTo="/dashboard" />
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: /back to dashboard/i })).toHaveAttribute(
      'href',
      '/dashboard'
    );
  });
});
