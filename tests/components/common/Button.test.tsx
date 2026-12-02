import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from '@components/common/Button/Button';

describe('Button', () => {
  it('renders its children', () => {
    render(<Button>Click me</Button>);
    expect(screen.getByRole('button', { name: /click me/i })).toBeInTheDocument();
  });

  it('calls onClick when pressed', () => {
    const onClick = jest.fn();
    render(<Button onClick={onClick}>Go</Button>);
    fireEvent.click(screen.getByRole('button', { name: /go/i }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is disabled when disabled or isLoading', () => {
    const { rerender } = render(<Button disabled>X</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
    rerender(<Button isLoading>X</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('shows a loading label with aria-busy and decorative spinner when isLoading', () => {
    render(<Button isLoading>Submit</Button>);
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    const spinner = button.querySelector('.animate-spin');
    expect(spinner).toHaveAttribute('aria-hidden', 'true');
  });

  it('defaults to type="button" and respects overrides', () => {
    const { rerender } = render(<Button>A</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
    rerender(<Button type="submit">A</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('type', 'submit');
  });

  it('forwards extra props and className', () => {
    render(
      <Button className="extra" data-testid="btn" aria-label="save">
        S
      </Button>
    );
    const btn = screen.getByTestId('btn');
    expect(btn).toHaveClass('extra');
    expect(btn).toHaveAttribute('aria-label', 'save');
  });
});
