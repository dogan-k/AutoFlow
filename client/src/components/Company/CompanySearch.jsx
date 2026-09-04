function CompanySearch({ search, setSearch }) {
      return (
          <div className="company-search">

                <input
                        type="text"
                                placeholder="🔍 Firma Ara..."
                                        value={search}
                                                onChange={(e) => setSearch(e.target.value)}
                                                      />

                                                          </div>
                                                            );
                                                            }

                                                            export default CompanySearch;
