import { Component } from 'react';
import { ScrollView } from 'react-native';
import { Button, C, Icon, T } from './ui';

/** Catches errors that would otherwise close the app: while drawing a screen, or in a tap or a timer.
 *  Shows the error text, so that a photo of the screen is enough to find the cause. */
export default class CrashScreen extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidMount() {
    if (__DEV__ || !global.ErrorUtils) return; // while developing, keep React Native's own error screen
    this.previous = global.ErrorUtils.getGlobalHandler();
    global.ErrorUtils.setGlobalHandler((error, fatal) => (fatal ? this.setState({ error }) : this.previous?.(error, fatal)));
  }

  componentWillUnmount() {
    if (this.previous) global.ErrorUtils.setGlobalHandler(this.previous);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <ScrollView style={{ backgroundColor: C.ground }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
        <Icon name="alert-circle-outline" size={44} color={C.red} />
        <T bold size={18}>कुछ गड़बड़ हो गई / Something went wrong</T>
        <T size={14} color={C.soft} selectable>{`${error?.message ?? error}\n\n${String(error?.stack ?? '').slice(0, 600)}`}</T>
        <Button label="फिर कोशिश करें / Try again" onPress={() => this.setState({ error: null })} />
      </ScrollView>
    );
  }
}
