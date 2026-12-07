function CompanySearch({ searchTerm, setSearchTerm }) {
    return (
        <div className="company-search">
            <input
                type="text"
                placeholder="🔍 Firma Ara..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
            />
        </div>
    );
}


export default CompanySearch;