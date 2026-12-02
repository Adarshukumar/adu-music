import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../src/App';

/**
 * Renders the real application shell against a mocked `/api` so the whole
 * first-load experience (catalog → feed → library → dock) is covered without a
 * network or a database.
 */
const tracks = [
  {
    id: 1,
    title: 'Kesariya',
    artist: 'Arijit Singh',
    image: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    audio: '',
    duration: 268,
    language: 'Hindi',
    source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  },
  {
    id: 2,
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh',
    image: 'https://i.ytimg.com/vi/Umqb9KENgmk/hqdefault.jpg',
    audio: '',
    duration: 262,
    language: 'Hindi',
    source_url: 'https://www.youtube.com/watch?v=Umqb9KENgmk',
  },
];

const playlists = [
  { id: 1, name: 'Late Night Hindi', description: 'Mellow Hindi songs', image: '', owner: 'editorial', track_ids: [1, 2] },
];

function json(payload: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } })
  );
}

beforeEach(() => {
  // jsdom lacks these browser APIs; the shell uses them for motion and carousels.
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  );
  Element.prototype.scrollTo = vi.fn();
  Element.prototype.scrollBy = vi.fn();
  window.scrollTo = vi.fn();
  localStorage.clear();
  localStorage.setItem('lf-language', 'Hindi');
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/catalog')) return json(tracks);
      if (url.includes('/api/feed')) return json({ tracks, playlists, track_ids: [1, 2] });
      if (url.includes('/api/library')) return json({ likes: [1], recent: [], settings: { quality: 'Auto', crossfade: false } });
      if (url.includes('/api/playlists')) return json(playlists);
      if (url.includes('/api/video')) return json({ status: 'not_found', message: 'No source' });
      return json({});
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('adu app shell', () => {
  it('renders the greeting, navigation and music dock', async () => {
    render(<App />);
    expect((await screen.findAllByRole('heading', { level: 1 })).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('navigation', { name: 'Main navigation' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('region', { name: 'Music player' }).length).toBeGreaterThan(0);
  });

  it('loads the catalog and shows artist releases', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getAllByText('Kesariya').length).toBeGreaterThan(0));
    expect(screen.getAllByText('Arijit Singh').length).toBeGreaterThan(0);
  });

  it('exposes the library in the main navigation', async () => {
    render(<App />);
    const [nav] = screen.getAllByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByRole('button', { name: 'Your library' })).toBeInTheDocument();
  });

  it('opens search with the ⌘K shortcut and focuses the input', async () => {
    render(<App />);
    const user = userEvent.setup();
    await user.keyboard('{Control>}k{/Control}');
    const inputs = await screen.findAllByRole('textbox', { name: 'Search music' });
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs).toContain(document.activeElement);
  });

  it('switches language and reloads the catalog for that language', async () => {
    render(<App />);
    const user = userEvent.setup();
    const [nav] = screen.getAllByRole('navigation', { name: 'Main navigation' });
    await user.click(within(nav).getByRole('button', { name: 'Discover' }));
    const [hindi] = await screen.findAllByRole('button', { name: 'Hindi' });
    await user.click(hindi);
    await waitFor(() => {
      const calls = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((call) => String(call[0]));
      expect(calls.some((url) => url.includes('language=Hindi'))).toBe(true);
    });
  });

  it('opens the about dialog from the footer', async () => {
    render(<App />);
    const user = userEvent.setup();
    const footers = await screen.findAllByRole('button', { name: 'About & sources' });
    await user.click(footers[0]);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('A little space for music.')).toBeInTheDocument();
  });

  it('surfaces an actionable error when the backend is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: 'Backend offline', code: 'X' }), { status: 503 })))
    );
    render(<App />);
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/Backend offline|temporarily unavailable/).length).toBeGreaterThan(0);
  });
});
