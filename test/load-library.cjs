const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const React = require('react');
const { transformSync } = require('@babel/core');

let beforeSectionMount;

class SectionList extends React.Component {
  constructor(props) {
    super(props);
    if (beforeSectionMount) {
      const callback = beforeSectionMount;
      beforeSectionMount = undefined;
      callback(props);
    }
  }

  render() {
    const { ListHeaderComponent, renderSectionHeader, renderItem, sections, refreshControl } = this.props;
    return React.createElement('section-list', null, ListHeaderComponent, renderSectionHeader(), refreshControl,
      sections.map((section, sectionIndex) => section.data.map((item, index) =>
        React.createElement(React.Fragment, { key: `${sectionIndex}-${index}` }, renderItem({ item, index }))
      ))
    );
  }
}

class Carousel extends React.Component {
  render() {
    return React.createElement('carousel', null, this.props.data.map((item, index) =>
      React.createElement(React.Fragment, { key: index }, this.props.renderItem({ item, index }))
    ));
  }
}

const native = {
  View: 'view', Text: 'text', SectionList, RefreshControl: 'refresh-control',
  TouchableOpacity: 'touchable', ScrollView: 'scroll-view',
  StyleSheet: { create: styles => styles },
  Dimensions: { get: () => ({ width: 375, height: 812 }) },
  Animated: {
    View: 'animated-view',
    Value: class { interpolate(config) { return config; } },
    createAnimatedComponent: component => component,
    event: () => () => {}
  }
};

const validator = () => null;
validator.isRequired = validator;
const propTypes = {
  array: validator, number: validator, object: validator, bool: validator, func: validator,
  oneOfType: () => validator
};
const cache = new Map();

function load(filename) {
  const absolute = path.resolve(__dirname, '..', filename);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const module = { exports: {} };
  cache.set(absolute, module);
  const { code } = transformSync(fs.readFileSync(absolute, 'utf8'), {
    filename: absolute,
    babelrc: false,
    configFile: false,
    plugins: [require.resolve('@babel/plugin-transform-react-jsx'), require.resolve('@babel/plugin-transform-modules-commonjs')]
  });
  function localRequire(name) {
    if (name === 'react-native') return native;
    if (name === '@itenl/react-native-snap-carousel') return Carousel;
    if (name === 'prop-types') return propTypes;
    if (name.startsWith('.') && !name.endsWith('.json')) {
      return load(path.relative(path.resolve(__dirname, '..'), path.resolve(path.dirname(absolute), name + '.js')));
    }
    return Module.createRequire(absolute)(name);
  }
  vm.runInThisContext(Module.wrap(code), { filename: absolute })(module.exports, localRequire, module, absolute, path.dirname(absolute));
  return module.exports;
}

module.exports = {
  ScrollableTabView: load('src/index.js').default,
  registry: load('src/useRefreshEndReached.js'),
  beforeSectionMount: callback => { beforeSectionMount = callback; }
};
