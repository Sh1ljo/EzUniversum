# Project goals

EzUniversum should be a good-looking space game that anyone can open, play, and explore. Players should not need a gaming PC, an install, or prior knowledge of flight controls.

## Performance is a feature

Smooth motion matters as much as visual detail. A beautiful scene that stutters feels worse than a simpler scene that flies smoothly. Many players will run the game on laptops with integrated graphics, older phones, or high-resolution screens with weak GPUs. Treat these devices as the main audience, not an edge case.

- Target a steady 60 frames per second on integrated laptop graphics. Never accept sustained drops below 50.
- Avoid hitches as well as low frame rates. Prepare shaders, textures, and geometry during loading, before the player starts flying.
- Measure before and after any change that touches rendering, shaders, textures, or the frame loop. Compare frame times on a low-end GPU with the destination body filling the screen.
- Keep per-frame work free of allocations. Reuse vectors, arrays, and objects in the animation loop.
- Prefer approaches that scale down gracefully. The renderer lowers its pixel ratio when frame rate stays below 50, so heavy effects cost resolution instead of smoothness.

## Visual quality

Keep the scene accurate and attractive: real NASA imagery, physically motivated lighting, and readable interface panels. When a visual improvement costs frame time, find the cheapest version that keeps most of the look, and confirm it does not push low-end devices below the frame-rate target.

## Accessibility

The game should be easy to start and easy to understand. Keep controls discoverable from the in-game legend and help dialog, respect reduced-motion preferences, and keep interface text legible on small screens.
