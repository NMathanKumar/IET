/**
 * Babel plugin used only by Jest.
 *
 * Vite exposes environment variables on `import.meta.env`. Jest runs tests as
 * CommonJS, where `import.meta` is a syntax error, so this plugin rewrites
 * `import.meta.env` to `process.env` while tests are transformed.
 *
 * Vite (dev server and production build) never loads this plugin, so
 * application code keeps using `import.meta.env` unchanged.
 */
module.exports = function importMetaEnvToProcessEnv({ types: t }) {
  return {
    name: 'import-meta-env-to-process-env',
    visitor: {
      MemberExpression(path) {
        const { node } = path;
        if (
          !node.computed &&
          t.isMetaProperty(node.object) &&
          node.object.meta.name === 'import' &&
          node.object.property.name === 'meta' &&
          t.isIdentifier(node.property, { name: 'env' })
        ) {
          path.replaceWith(t.memberExpression(t.identifier('process'), t.identifier('env')));
        }
      },
    },
  };
};
