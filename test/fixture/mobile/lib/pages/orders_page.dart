class OrdersPage extends StatefulWidget {}
class _OrdersPageState extends State<OrdersPage> {
  @override
  void initState() {
    super.initState();
    context.read<OrdersBloc>().add(LoadOrders());
    Timer.periodic(const Duration(seconds: 30), (_) {
      context.read<OrdersBloc>().add(LoadOrders());
    });
  }
  Widget build(BuildContext context) {
    return TextButton(onPressed: () => context.read<OrdersBloc>().add(RemoveOrder(1)));
  }
}
