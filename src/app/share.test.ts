import { describe, expect, it, vi } from 'vitest';
import { shareDeStress, wishlistMailto } from './share';

describe('«¡Quiero DeStress 2.0!» mailto', () => {
  it('decodes to exactly the recipient, subject and body of the brief', () => {
    const link = wishlistMailto();
    const [scheme, rest] = [link.slice(0, 7), link.slice(7)];
    expect(scheme).toBe('mailto:');
    const [to, query] = rest.split('?');
    const params = Object.fromEntries(query!.split('&').map((p) => p.split('=').map(decodeURIComponent)));
    expect(to).toBe('luis.rogero@tallertechnologies.net');
    expect(Object.keys(params)).toEqual(['subject', 'body']);
    expect(params.subject).toBe('¡Quiero DeStress 2.0!');
    const body: string = params.body;
    expect(body).toBe(
      '¡Hola!\n\nHe completado los tres desafíos de DeStress y me gustaría que desarrollen una segunda versión con nuevos minijuegos.\n\nMis sugerencias para la próxima versión son:\n',
    );
  });
});

describe('Compartir DeStress', () => {
  const url = 'https://example.test/destress/';

  it('uses the browser share sheet when it exists', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    expect(await shareDeStress({ share, clipboard: { writeText } }, url)).toBe('shared');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url }));
    expect(writeText).not.toHaveBeenCalled();
  });

  it('closing the share sheet is not an error', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancel', 'AbortError'));
    expect(await shareDeStress({ share }, url)).toBe('shared');
  });

  it('otherwise copies the link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await shareDeStress({ clipboard: { writeText } }, url)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(url);
  });

  it('if copying fails (or there is no clipboard), the link is shown to copy by hand', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    expect(await shareDeStress({ clipboard: { writeText } }, url)).toBe('manual');
    expect(await shareDeStress({}, url)).toBe('manual');
  });
});
