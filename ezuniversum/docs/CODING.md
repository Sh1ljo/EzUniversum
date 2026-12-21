# Coding conventions

Write project code without comments. This applies to JavaScript, GLSL, HTML, CSS, server code, and tests. Put scientific sources, units, and design explanations in the project guides. Preserve upstream library distributions and their license notices.

Choose names that describe what a value measures or what an operation does. Keep units explicit at conversion boundaries. Split a function when input handling, physics, and rendering start to mix. Keep steps in their natural order and avoid nested expressions that hide changes to state.

Reuse vectors during frame updates. Keep mutable simulation state per flight. If a data load fails, surface the failure to the caller or player. Exercise changes through the same simulation functions or controls used by the running application.
