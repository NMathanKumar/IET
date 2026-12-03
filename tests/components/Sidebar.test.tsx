import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from '@components/Sidebar/Sidebar';

const mockNavigate = jest.fn();
const mockSignOut = jest.fn();
const mockProfileContext = {
  profile: { displayName: '', email: '' },
  isLoading: false,
};

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => ({ signOut: mockSignOut }),
}));

jest.mock('@context/UserProfileContext', () => ({
  useUserProfileContext: () => mockProfileContext,
}));

function setProfile(displayName: string, email: string, isLoading = false) {
  mockProfileContext.profile = { displayName, email };
  mockProfileContext.isLoading = isLoading;
}

function renderSidebar(path = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar />
    </MemoryRouter>
  );
}

function avatar(container: HTMLElement): HTMLElement {
  const el = container.querySelector('.rounded-full');
  if (!el) throw new Error('Avatar not found');
  return el as HTMLElement;
}

describe('Sidebar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setProfile('Agnes Lee', 'agnes@example.com');
  });

  it('renders the logo link and all navigation items', () => {
    renderSidebar();
    expect(screen.getByAltText('IDP English Test').closest('a')).toHaveAttribute(
      'href',
      '/dashboard'
    );
    const expected: [string, string][] = [
      ['Dashboard', '/dashboard'],
      ['My Results', '/results'],
      ['Practice', '/practice'],
      ['Purchase Test', '/book'],
      ['Settings', '/settings'],
    ];
    for (const [name, href] of expected) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('highlights only the active route', () => {
    renderSidebar('/results');
    expect(screen.getByRole('link', { name: 'My Results' })).toHaveClass('text-brand-primary');
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveClass('text-slate');
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveClass('text-brand-primary');
  });

  it('keeps Purchase Test highlighted in the sidebar on /book', () => {
    renderSidebar('/book');
    expect(screen.getByRole('link', { name: 'Purchase Test' })).toHaveClass('text-brand-primary');
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveClass('text-brand-primary');
  });

  it('shows the display name, email and initials', () => {
    const { container } = renderSidebar();
    expect(screen.getByText('Agnes Lee')).toBeInTheDocument();
    expect(screen.getByText('agnes@example.com')).toBeInTheDocument();
    expect(avatar(container)).toHaveTextContent('AL');
  });

  it('uses at most two initials', () => {
    setProfile('mary  jane watson', 'mjw@example.com');
    const { container } = renderSidebar();
    expect(avatar(container)).toHaveTextContent(/^MJ$/);
  });

  it('shows a loading skeleton while the name is loading', () => {
    setProfile('', 'agnes@example.com', true);
    const { container } = renderSidebar();
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(container.querySelector('.animate-pulse')).toBeInTheDocument();
    expect(avatar(container)).toHaveTextContent(/^$/);
  });

  it('does not show the skeleton when a cached name exists during loading', () => {
    setProfile('Agnes Lee', 'agnes@example.com', true);
    const { container } = renderSidebar();
    expect(container.querySelector('[aria-busy="false"]')).toBeInTheDocument();
    expect(screen.getByText('Agnes Lee')).toBeInTheDocument();
  });

  it('falls back to the email once loading finishes without a name', () => {
    setProfile('', 'agnes@example.com');
    const { container } = renderSidebar();
    expect(screen.getAllByText('agnes@example.com')).toHaveLength(2);
    expect(avatar(container)).toHaveTextContent(/^A$/);
  });

  it('shows "U" initials when there is no name or email', () => {
    setProfile('', '');
    const { container } = renderSidebar();
    expect(avatar(container)).toHaveTextContent(/^U$/);
  });

  it('signs out and redirects to sign in', async () => {
    mockSignOut.mockResolvedValue(undefined);
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/signin', { replace: true })
    );
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});
