const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const React = require('react');
const { create, act } = require('react-test-renderer');
const { ScrollableTabView, registry, beforeSectionMount } = require('./load-library.cjs');

const mounted = [];
function mount(props) {
  let renderer;
  act(() => { renderer = create(React.createElement(ScrollableTabView, { firstIndex: 0, ...props })); });
  mounted.push(renderer);
  return renderer;
}

afterEach(() => {
  act(() => { mounted.splice(0).forEach(renderer => renderer.unmount()); });
  registry.onceMap.clear();
  registry.refreshMap.clear();
  registry.endReachedhMap.clear();
  beforeSectionMount(undefined);
});

test('#33 refresh and end-reached handlers see the latest function-screen state', () => {
  let setType;
  const calls = [];
  function Screen({ initScreen, onRefresh, onEndReached }) {
    initScreen();
    const [type, set] = React.useState('A');
    setType = set;
    onRefresh(toggled => { calls.push(`refresh:${type}`); toggled(false); });
    onEndReached(() => calls.push(`end:${type}`));
    return null;
  }
  const renderer = mount({ stacks: [{ screen: Screen }] });
  act(() => setType('B'));
  act(() => { renderer.getInstance()._onRefresh(); renderer.getInstance()._onEndReached(); });
  assert.deepEqual(calls, ['refresh:B', 'end:B']);
  act(() => renderer.getInstance().getCurrentRef().onRefresh());
  assert.equal(calls[2], 'refresh:B');
});

test('#34 function-screen ref is restored after A → B → A with caching disabled', () => {
  const calls = [];
  function Screen({ initScreen, onEndReached, label }) {
    initScreen();
    onEndReached(() => calls.push(label));
    return null;
  }
  const renderer = mount({ enableCachePage: false, stacks: [
    { screen: Screen, toProps: { label: 'A' } },
    { screen: Screen, toProps: { label: 'B' } }
  ] });
  const instance = renderer.getInstance();
  act(() => instance._onEndReached());
  act(() => instance.toTabView(1));
  act(() => instance._onEndReached());
  act(() => instance.toTabView(0));
  assert.ok(instance.getCurrentRef());
  act(() => instance._onEndReached());
  assert.deepEqual(calls, ['A', 'B', 'A']);
});

test('#34 function screens register automatically without an initScreen call', () => {
  let calls = 0;
  function Screen({ onEndReached }) { onEndReached(() => calls++); return null; }
  const renderer = mount({ stacks: [{ screen: Screen }] });
  assert.ok(renderer.getInstance().getCurrentRef());
  act(() => renderer.getInstance()._onEndReached());
  assert.equal(calls, 1);
});

test('the same function screen in separate TabViews keeps separate callbacks and refs', () => {
  const calls = [];
  function Screen({ initScreen, onEndReached, label }) {
    initScreen();
    onEndReached(() => calls.push(label));
    return null;
  }
  const first = mount({ stacks: [{ screen: Screen, toProps: { label: 'first' } }] });
  const second = mount({ stacks: [{ screen: Screen, toProps: { label: 'second' } }] });
  assert.notEqual(first.getInstance().getCurrentRef(), second.getInstance().getCurrentRef());
  act(() => { first.getInstance()._onEndReached(); second.getInstance()._onEndReached(); });
  assert.deepEqual(calls, ['first', 'second']);
});

test('cached tabs using the same function screen retain their own handlers', () => {
  const calls = [];
  function Screen({ initScreen, onRefresh, onEndReached, label }) {
    initScreen();
    onRefresh(() => calls.push(`refresh:${label}`));
    onEndReached(() => calls.push(`end:${label}`));
    return null;
  }
  const instance = mount({ stacks: [
    { screen: Screen, toProps: { label: 'A' } },
    { screen: Screen, toProps: { label: 'B' } }
  ] }).getInstance();
  act(() => instance.toTabView(1));
  act(() => { instance._onRefresh(); instance._onEndReached(); });
  act(() => instance.toTabView(0));
  act(() => { instance._onRefresh(); instance._onEndReached(); });
  assert.deepEqual(calls, ['refresh:B', 'end:B', 'refresh:A', 'end:A']);
});

test('reusing frozen class-screen stacks does not mutate input or steal another owner ref', () => {
  class Screen extends React.Component { render() { return null; } }
  const stacks = Object.freeze([Object.freeze({ screen: Screen })]);
  const first = mount({ stacks });
  const second = mount({ stacks });
  assert.equal(stacks[0].screen, Screen);
  assert.ok(first.getInstance().getCurrentRef() instanceof Screen);
  assert.ok(second.getInstance().getCurrentRef() instanceof Screen);
  assert.notEqual(first.getInstance().getCurrentRef(), second.getInstance().getCurrentRef());
});

test('function-screen registrations are removed on unmount', () => {
  function Screen({ initScreen, onRefresh, onEndReached }) {
    initScreen(); onRefresh(() => {}); onEndReached(() => {}); return null;
  }
  const renderer = mount({ stacks: [{ screen: Screen }] });
  assert.equal(registry.refreshMap.size, 1);
  act(() => renderer.unmount());
  assert.equal(registry.onceMap.size, 0);
  assert.equal(registry.refreshMap.size, 0);
  assert.equal(registry.endReachedhMap.size, 0);
});

test('parent updates preserve function-screen state and register callbacks using the latest props', () => {
  const calls = [];
  let setType;
  let mounts = 0;
  function Screen({ initScreen, onRefresh, version }) {
    initScreen();
    const [type, set] = React.useState('A');
    setType = set;
    React.useEffect(() => { mounts++; }, []);
    onRefresh(() => calls.push(`${type}:${version}`));
    return null;
  }
  const renderer = mount({ stacks: [{ screen: Screen }], mappingProps: { version: 1 } });
  const firstRef = renderer.getInstance().getCurrentRef();
  act(() => setType('B'));
  act(() => renderer.update(React.createElement(ScrollableTabView, {
    firstIndex: 0, stacks: [{ screen: Screen }], mappingProps: { version: 2 }
  })));
  assert.equal(mounts, 1);
  assert.equal(renderer.getInstance().getCurrentRef(), firstRef);
  act(() => renderer.getInstance()._onRefresh());
  assert.deepEqual(calls, ['B:2']);
});

test('clearStacks releases handlers and restoring the same input registers a fresh screen', () => {
  let calls = 0;
  function Screen({ initScreen, onRefresh, onEndReached }) {
    initScreen(); onRefresh(() => {}); onEndReached(() => calls++); return null;
  }
  const stacks = Object.freeze([Object.freeze({ screen: Screen })]);
  const renderer = mount({ stacks });
  const instance = renderer.getInstance();
  const firstRef = instance.getCurrentRef();
  act(() => instance.clearStacks());
  assert.equal(registry.refreshMap.size, 0);
  assert.equal(registry.endReachedhMap.size, 0);
  act(() => renderer.update(React.createElement(ScrollableTabView, { firstIndex: 0, stacks })));
  assert.ok(instance.getCurrentRef());
  assert.notEqual(instance.getCurrentRef(), firstRef);
  act(() => instance._onEndReached());
  assert.equal(calls, 1);
});

test('class-screen callbacks and sticky screenContext still use the real child instance', () => {
  const calls = [];
  let stickyContext;
  class Screen extends React.Component {
    onRefresh(toggled) { calls.push('refresh'); toggled(false); }
    onEndReached() { calls.push('end'); }
    render() { return null; }
  }
  function Sticky({ screenContext }) { stickyContext = screenContext; return null; }
  const instance = mount({ stacks: [{ screen: Screen, sticky: Sticky }] }).getInstance();
  assert.ok(instance.getCurrentRef() instanceof Screen);
  assert.equal(stickyContext, instance.getCurrentRef());
  act(() => { instance._onRefresh(); instance._onEndReached(); });
  assert.deepEqual(calls, ['refresh', 'end']);
});

test('class-screen refs also survive returning to an uncached tab', () => {
  const calls = [];
  class Screen extends React.Component {
    onEndReached() { calls.push(this.props.label); }
    render() { return null; }
  }
  const instance = mount({ enableCachePage: false, stacks: [
    { screen: Screen, toProps: { label: 'A' } },
    { screen: Screen, toProps: { label: 'B' } }
  ] }).getInstance();
  const firstRef = instance.getCurrentRef();
  act(() => instance.toTabView(1));
  act(() => instance._onEndReached());
  act(() => instance.toTabView(0));
  assert.ok(instance.getCurrentRef() instanceof Screen);
  assert.notEqual(instance.getCurrentRef(), firstRef);
  act(() => instance._onEndReached());
  assert.deepEqual(calls, ['B', 'A']);
});

test('end-reached arriving before the screen mounts is delivered once after ref registration', () => {
  let calls = 0;
  function Screen({ initScreen, onEndReached }) { initScreen(); onEndReached(() => calls++); return null; }
  beforeSectionMount(props => { props.onEndReached(); props.onEndReached(); });
  mount({ stacks: [{ screen: Screen }] });
  assert.equal(calls, 1);
});

test('an asynchronous end-reached hook cannot deliver an old event to a newly selected tab', () => {
  const calls = [];
  let next;
  function Screen({ initScreen, onEndReached, label }) {
    initScreen(); onEndReached(() => calls.push(label)); return null;
  }
  const instance = mount({
    stacks: [{ screen: Screen, toProps: { label: 'A' } }, { screen: Screen, toProps: { label: 'B' } }],
    onBeforeEndReached: callback => { next = callback; }
  }).getInstance();
  act(() => instance._onEndReached());
  act(() => instance.toTabView(1));
  act(() => next());
  assert.deepEqual(calls, []);
});

test('an asynchronous end-reached hook has no effect after its TabView unmounts', () => {
  let calls = 0;
  let next;
  function Screen({ onEndReached }) { onEndReached(() => calls++); return null; }
  const renderer = mount({ stacks: [{ screen: Screen }], onBeforeEndReached: callback => { next = callback; } });
  act(() => renderer.getInstance()._onEndReached());
  act(() => renderer.unmount());
  act(() => next());
  assert.equal(calls, 0);
  assert.equal(registry.endReachedhMap.size, 0);
});
