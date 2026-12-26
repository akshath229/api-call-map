class Remover { Future<void> cancel(int id) async { await dio.get('/orders/$id'); } }
class TimerPage extends StatefulWidget {}
class _TimerPageState extends State<TimerPage> {
  @override
  void dispose() { _subscription?.cancel(); super.dispose(); }
  Widget build(BuildContext context) => TextButton(onPressed: () => Remover().cancel(1));
}
