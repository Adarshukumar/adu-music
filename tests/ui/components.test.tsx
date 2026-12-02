import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import CleanThumb from '../../src/components/CleanThumb';

describe('CleanThumb', () => {
  it('renders an accessible image element for a track cover', () => {
    render(<CleanThumb src="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" alt="Kesariya cover" />);
    const image = screen.getByRole('img', { name: 'Kesariya cover' });
    expect(image).toBeInTheDocument();
    expect(image.getAttribute('src')).toContain('i.ytimg.com');
    expect(image.getAttribute('loading')).toBe('lazy');
  });

  it('always renders an img element, leaving src empty when no artwork exists', () => {
    const { container } = render(<CleanThumb src="" alt="No artwork" />);
    const image = container.querySelector('img');
    expect(image).not.toBeNull();
    expect(image?.hasAttribute('src')).toBe(false);
    expect(image?.getAttribute('alt')).toBe('No artwork');
  });

  it('honours eager loading for above-the-fold covers', () => {
    render(<CleanThumb src="https://cdn.example.com/a.jpg" alt="Eager cover" loading="eager" />);
    expect(screen.getByRole('img', { name: 'Eager cover' }).getAttribute('loading')).toBe('eager');
  });
});
