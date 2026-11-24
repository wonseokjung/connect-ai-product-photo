// The words we give an image model. The product is already on the canvas; only the background changes.
export function scenePrompt(theme, product) {
  return [
    `Product photography edit. Keep ${product} from the reference image exactly as it is:`,
    'the same position in the frame, the same size, the same angle, the same shape, the same colours,',
    'the same label text and logo, nothing added on it and nothing covering it.',
    `Replace only the plain grey background with a new scene: ${theme.scene}.`,
    `Lighting: ${theme.light}.`,
    'The product sits naturally in the scene with a soft, realistic contact shadow and believable reflections on the surface under it.',
    'High-end commercial product photograph, 100mm lens at f/8, sharp product, natural depth of field behind,',
    'photorealistic, no text, no watermark, no extra copies of the product, no hands.',
  ].join(' ');
}

export function lightPrompt(product) {
  return `Relight edit. Keep everything in the image exactly as it is: ${product}, its label text, logo, shape, colours, position and size, and the whole background. `
    + 'Only blend the product into the scene: match the light direction and colour temperature on its outer edges, add a gentle rim of reflected light from the surroundings, '
    + 'and deepen the soft contact shadow where it meets the surface. Photorealistic, subtle, no new objects, no text.';
}

export const productPhrase = (display, note) => (note ? note : `the product (${display.toLowerCase()})`);
