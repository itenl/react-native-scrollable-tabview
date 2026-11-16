import React, { PureComponent } from 'react';
import { onRefresh, triggerRefresh, onEndReached, triggerEndReached, clearScreen } from './useRefreshEndReached';

export default (WrappedComponent, getRef, toggledRefreshing) => {
  const isClassComponent = !!(WrappedComponent.prototype && WrappedComponent.prototype.isReactComponent);
  return class HocComponent extends PureComponent {
    static __HOCNAME__ = 'HocComponent';
    constructor(props) {
      super(props);
      this.__HOCNAME__ = 'HocComponent';
      // A function component has no React instance. Give each mounted page its own registration key.
      this.screenRef = {};
    }

    componentDidMount() {
      if (!isClassComponent) getRef(this.screenRef);
    }

    componentWillUnmount() {
      clearScreen(this.screenRef);
      getRef(null);
    }

    _setRef = comp => {
      // In release builds the ref can point at an intermediate HOC.
      if (comp && !comp.__HOCNAME__) getRef(comp);
    };

    // Kept for existing function screens; registration now happens automatically after mount.
    _initScreen = () => {};

    _onRefresh = callback => {
      onRefresh(this.screenRef, callback);
      this.screenRef.onRefresh = this._triggerRefresh;
    };

    _triggerRefresh = (toggled = toggledRefreshing) => triggerRefresh(this.screenRef, toggled);

    _onEndReached = callback => {
      onEndReached(this.screenRef, callback);
      this.screenRef.onEndReached = this._triggerEndReached;
    };

    _triggerEndReached = () => triggerEndReached(this.screenRef);

    render() {
      if (!isClassComponent) {
        return <WrappedComponent initScreen={this._initScreen} onRefresh={this._onRefresh} onEndReached={this._onEndReached} {...this.props} />;
      }
      return <WrappedComponent {...this.props} ref={this._setRef} />;
    }
  };
};
