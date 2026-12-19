// Independent implementation of the sample service contract. Amounts are cents.
public static class Reference {
    public static long Charge(long units) {
        if (units < 0) return -1;
        if (units < 1001) return 0;
        long extra = units - 1000;
        return (extra / 250 + (extra % 250 == 0 ? 0 : 1)) * 35;
    }
}
